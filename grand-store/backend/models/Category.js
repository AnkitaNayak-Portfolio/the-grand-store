const mongoose = require('mongoose');

const categorySchema = new mongoose.Schema({
  name: {
    type: String,
    required: true,
    unique: true,
    trim: true,
  },
  slug: {
    type: String,
    required: true,
    unique: true,
    lowercase: true,
  },
  description: {
    type: String,
    default: '',
  },
  isActive: {
    type: Boolean,
    default: true,
  },
  image: {
    url: { type: String, default: '' },
    public_id: { type: String, default: '' }
  },
  imageUrl: {
    type: String,
    default: ''
  },
  brandLogos: [
    {
      url: { type: String, required: true },
      public_id: { type: String, required: true }
    }
  ],
  subcategoryImages: [
    {
      name: { type: String, required: true, trim: true },
      url: { type: String, default: '' },
      public_id: { type: String, default: '' }
    }
  ]
}, { timestamps: true });

module.exports = mongoose.model('Category', categorySchema);
