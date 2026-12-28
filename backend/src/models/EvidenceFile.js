import mongoose from 'mongoose';


const schema = new mongoose.Schema({
  _id: String, 
  data: { type: Buffer, required: true }
}, { timestamps: { createdAt: true, updatedAt: false }, versionKey: false });
export const EvidenceFile = mongoose.model('EvidenceFile', schema, 'evidence_files');
