const mongoose = require('mongoose')

let messageSchema = new mongoose.Schema({
    from: {
        type: mongoose.Types.ObjectId,
        ref: 'user',
        required: true
    },
    to: {
        type: mongoose.Types.ObjectId,
        ref: 'user',
        required: true
    },
    contentMessage: {
        type: {
            type: String,
            enum: ['file', 'text'],
            required: true
        },
        content: {
            type: String,
            required: true
        }
    }
}, {
    timestamps: true
})

module.exports = mongoose.model('message', messageSchema)
