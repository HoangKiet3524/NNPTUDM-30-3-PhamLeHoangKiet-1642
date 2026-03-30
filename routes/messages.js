var express = require("express");
var router = express.Router();
let mongoose = require('mongoose')
let messageModel = require('../schemas/messages')
let userModel = require('../schemas/users')
let { checkLogin } = require('../utils/authHandler')
let { uploadFile } = require('../utils/uploadHandler')

function buildFileUrl(req, filename) {
    return req.protocol + '://' + req.get('host') + '/upload/' + filename;
}

router.get('/:userID', checkLogin, async function (req, res, next) {
    try {
        let currentUserId = new mongoose.Types.ObjectId(req.userId);
        let otherUserId = new mongoose.Types.ObjectId(req.params.userID);
        let messages = await messageModel.find({
            $or: [
                { from: currentUserId, to: otherUserId },
                { from: otherUserId, to: currentUserId }
            ]
        })
            .sort({ createdAt: 1 })
            .populate({ path: 'from', select: 'username email fullName avatarUrl' })
            .populate({ path: 'to', select: 'username email fullName avatarUrl' });
        res.send(messages);
    } catch (error) {
        res.status(400).send({
            message: error.message
        })
    }
})

router.post('/', checkLogin, uploadFile.single('file'), async function (req, res, next) {
    try {
        let to = req.body.to;
        if (!to) {
            return res.status(400).send({
                message: "to khong duoc de trong"
            })
        }
        let receiver = await userModel.findOne({
            _id: to,
            isDeleted: false
        });
        if (!receiver) {
            return res.status(404).send({
                message: "user nhan khong ton tai"
            })
        }

        let contentMessage;
        if (req.file) {
            contentMessage = {
                type: 'file',
                content: buildFileUrl(req, req.file.filename)
            };
        } else if (req.body.content) {
            contentMessage = {
                type: 'text',
                content: req.body.content
            };
        } else {
            return res.status(400).send({
                message: "content khong duoc de trong"
            })
        }

        let newMessage = await new messageModel({
            from: req.userId,
            to: to,
            contentMessage: contentMessage
        }).save();
        await newMessage.populate({ path: 'from', select: 'username email fullName avatarUrl' });
        await newMessage.populate({ path: 'to', select: 'username email fullName avatarUrl' });
        res.send(newMessage);
    } catch (error) {
        res.status(400).send({
            message: error.message
        })
    }
})

router.get('/', checkLogin, async function (req, res, next) {
    try {
        let currentUserId = new mongoose.Types.ObjectId(req.userId);
        let conversations = await messageModel.aggregate([
            {
                $match: {
                    $or: [
                        { from: currentUserId },
                        { to: currentUserId }
                    ]
                }
            },
            {
                $addFields: {
                    partnerId: {
                        $cond: [{ $eq: ['$from', currentUserId] }, '$to', '$from']
                    }
                }
            },
            {
                $sort: { createdAt: -1 }
            },
            {
                $group: {
                    _id: '$partnerId',
                    message: { $first: '$$ROOT' }
                }
            },
            {
                $replaceRoot: { newRoot: '$message' }
            },
            {
                $sort: { createdAt: -1 }
            }
        ]);

        let populated = await messageModel.populate(conversations, [
            { path: 'from', select: 'username email fullName avatarUrl' },
            { path: 'to', select: 'username email fullName avatarUrl' }
        ]);
        res.send(populated);
    } catch (error) {
        res.status(400).send({
            message: error.message
        })
    }
})

module.exports = router;
