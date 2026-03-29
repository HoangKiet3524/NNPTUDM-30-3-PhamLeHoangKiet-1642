const nodemailer = require("nodemailer");


const transporter = nodemailer.createTransport({
    host: "sandbox.smtp.mailtrap.io",
    port: 2525,
    secure: false, // Use true for port 465, false for port 587
    auth: {
        user: "18e39a46056122",
        pass: "dd80048bfbf897",
    },
});

module.exports = {
    sendMail: async function (to, url) {
        const info = await transporter.sendMail({
            from: 'admin@heha.com',
            to: to,
            subject: "Reset Password email",
            text: "click vao day de reset password", // Plain-text version of the message
            html: "click vao <a href=" + url + ">day</a> de reset password", // HTML version of the message
        });
    },
    sendAccountPassword: async function (to, username, password) {
        await transporter.sendMail({
            from: 'admin@heha.com',
            to: to,
            subject: "Thong tin tai khoan",
            text: "Tai khoan cua ban da duoc tao. Username: " + username + ". Password: " + password,
            html:
                "<p>Tai khoan cua ban da duoc tao.</p>" +
                "<p><strong>Username:</strong> " + username + "</p>" +
                "<p><strong>Password:</strong> " + password + "</p>" +
                "<p>Vui long dang nhap va doi mat khau sau lan dang nhap dau tien.</p>",
        });
    }
}
