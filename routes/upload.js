var express = require("express");
var router = express.Router();
let { uploadImage, uploadExcel } = require('../utils/uploadHandler')
let path = require('path')
let fs = require('fs')
let exceljs = require('exceljs')
let productModel = require('../schemas/products')
let InventoryModel = require('../schemas/inventories')
const { default: mongoose } = require('mongoose');
var slugify = require('slugify')
let crypto = require('crypto')
let roleModel = require('../schemas/roles')
let cartModel = require('../schemas/carts')
let userController = require('../controllers/users')
let { sendAccountPassword } = require('../utils/mailHandler')

function generateRandomPassword(length = 16) {
    let chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789!@#$%^&*';
    let bytes = crypto.randomBytes(length * 2);
    let password = '';
    for (let index = 0; index < bytes.length && password.length < length; index++) {
        password += chars[bytes[index] % chars.length];
    }
    return password;
}

function isValidEmail(email) {
    return /^\S+@\S+\.\S+$/.test(email);
}

function getCellText(cellValue) {
    if (cellValue === null || cellValue === undefined) {
        return '';
    }
    if (typeof cellValue === 'string' || typeof cellValue === 'number' || typeof cellValue === 'boolean') {
        return cellValue.toString().trim();
    }
    if (cellValue.text) {
        return cellValue.text.toString().trim();
    }
    if (cellValue.hyperlink) {
        return cellValue.hyperlink.toString().trim();
    }
    if (Array.isArray(cellValue.richText)) {
        return cellValue.richText.map(function (item) {
            return item.text || '';
        }).join('').trim();
    }
    if (cellValue.result) {
        return cellValue.result.toString().trim();
    }
    return '';
}

router.post('/single', uploadImage.single('file'), function (req, res, next) {
    if (!req.file) {
        res.status(404).send({
            message: "file not found"
        })
    }
    res.send({
        filename: req.file.filename,
        path: req.file.path,
        size: req.file.size
    })
})
router.post('/multiple', uploadImage.array('files', 5), function (req, res, next) {
    if (!req.files) {
        res.status(404).send({
            message: "file not found"
        })
    }
    console.log(req.files);
    let filesInfor = req.files.map(e => {
        return {
            filename: e.filename,
            path: e.path,
            size: e.size
        }
    })
    res.send(filesInfor)
})
router.get('/:filename', function (req, res, next) {
    let pathFile = path.join(__dirname, '../uploads', req.params.filename)
    res.sendFile(pathFile)
})

router.post('/excel/v1', uploadExcel.single('file'), async function (req, res, next) {
    let filePath = path.join(__dirname, '../uploads', req.file.filename);
    //workbook->n x worksheet-> n x row -> n x cell
    let workBook = new exceljs.Workbook();
    await workBook.xlsx.readFile(filePath);
    let workSheet = workBook.worksheets[0];
    let errors = [];
    let products = await productModel.find({});
    let productTitles = products.map(e => {
        return e.title
    })
    let productSkus = products.map(e => {
        return e.sku
    })
    let result = []
    for (let index = 2; index < workSheet.rowCount; index++) {
        let rowError = []
        let row = workSheet.getRow(index);
        let sku = row.getCell(1).value;
        let title = row.getCell(2).value;
        let category = row.getCell(3).value;
        let price = Number.parseInt(row.getCell(4).value);
        let stock = Number.parseInt(row.getCell(5).value);
        if (productSkus.includes(sku)) {
            rowError.push("sku bi trung "+sku)
        }
        if (productTitles.includes(title)) {
            rowError.push("title bi trung "+title)
        }
        if (price < 0 || isNaN(price)) {
            rowError.push("price khong hop le:  " + row.getCell(4).value)
        }
        if (stock < 0 || isNaN(stock)) {
            rowError.push("stock khong hop le " + row.getCell(5).value)
        }
        if (rowError.length > 0) {
            errors.push(rowError)
            result.push(rowError)
        } else {
            let session = await mongoose.startSession();
            session.startTransaction()
            try {
                let newItem = new productModel({
                    sku: sku,
                    title: title,
                    slug: slugify(title, {
                        replacement: '-',
                        remove: undefined,
                        lower: false,
                        strict: false,
                        locale: 'vi'
                    }),
                    price: price,
                    description: title,
                    category: category
                })
                //replica set
                let newProduct = await newItem.save({ session });
                console.log(newProduct);
                let newInventory = new InventoryModel({
                    product: newProduct._id,
                    stock: stock
                })
                newInventory = await newInventory.save({ session });
                await newInventory.populate('product')
                await session.commitTransaction()
                await session.endSession()
                productTitles.push(title);
                productSkus.push(sku)
                result.push(newInventory)
                //res.send(newInventory);
            } catch (errorCreate) {
                await session.abortTransaction()
                await session.endSession();
                errors.push(errorCreate.message)
                result.push(errorCreate.message)
            }
        }
    }
    res.send(result);
    fs.unlinkSync(filePath)

})

router.post('/users/v1', uploadExcel.single('file'), async function (req, res, next) {
    if (!req.file) {
        return res.status(400).send({
            message: "file not found"
        })
    }

    let roleQuery = req.body.roleName ? { name: req.body.roleName, isDeleted: false } : { name: 'USER', isDeleted: false };
    if (req.body.roleId) {
        roleQuery = { _id: req.body.roleId, isDeleted: false };
    }

    let role = await roleModel.findOne(roleQuery);
    if (!role) {
        fs.unlinkSync(path.join(__dirname, '../uploads', req.file.filename));
        return res.status(400).send({
            message: "role not found"
        })
    }

    let filePath = path.join(__dirname, '../uploads', req.file.filename);
    let workBook = new exceljs.Workbook();

    try {
        await workBook.xlsx.readFile(filePath);
        let workSheet = workBook.worksheets[0];
        if (!workSheet) {
            return res.status(400).send({
                message: "file excel khong co du lieu"
            })
        }

        let existedUsers = await mongoose.model('user').find({
            isDeleted: false
        }).select('username email');
        let usernames = new Set(existedUsers.map(e => e.username));
        let emails = new Set(existedUsers.map(e => e.email));
        let result = [];

        for (let index = 2; index <= workSheet.rowCount; index++) {
            let row = workSheet.getRow(index);
            let username = getCellText(row.getCell(1).value);
            let email = getCellText(row.getCell(2).value).toLowerCase();
            let rowErrors = [];

            if (!username) {
                rowErrors.push("username khong duoc de trong");
            }
            if (!email) {
                rowErrors.push("email khong duoc de trong");
            } else if (!isValidEmail(email)) {
                rowErrors.push("email khong hop le");
            }
            if (usernames.has(username)) {
                rowErrors.push("username bi trung: " + username);
            }
            if (emails.has(email)) {
                rowErrors.push("email bi trung: " + email);
            }

            if (rowErrors.length > 0) {
                result.push({
                    row: index,
                    status: "error",
                    errors: rowErrors
                });
                continue;
            }

            let password = generateRandomPassword(16);
            let createdUser;

            try {
                createdUser = await userController.CreateAnUser(
                    username,
                    password,
                    email,
                    role._id,
                    "",
                    "",
                    false
                );

                await new cartModel({
                    user: createdUser._id
                }).save();

                try {
                    await sendAccountPassword(email, username, password);
                } catch (error) {
                    console.log("send mail error:", error.message);
                }

                usernames.add(username);
                emails.add(email);
                result.push({
                    row: index,
                    status: "success",
                    username: username,
                    email: email,
                    userId: createdUser._id
                });
            } catch (errorCreate) {
                if (createdUser && createdUser._id) {
                    await cartModel.deleteOne({ user: createdUser._id });
                    await mongoose.model('user').deleteOne({ _id: createdUser._id });
                }
                result.push({
                    row: index,
                    status: "error",
                    username: username,
                    email: email,
                    errors: [errorCreate.message]
                });
            }
        }

        res.send({
            role: {
                id: role._id,
                name: role.name
            },
            totalRows: Math.max(workSheet.rowCount - 1, 0),
            result: result
        });
    } catch (error) {
        res.status(400).send({
            message: error.message
        });
    } finally {
        if (fs.existsSync(filePath)) {
            fs.unlinkSync(filePath)
        }
    }
})

module.exports = router;
