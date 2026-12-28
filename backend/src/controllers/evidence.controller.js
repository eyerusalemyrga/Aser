import * as evidence from '../services/evidenceService.js';
import { asyncHandler } from '../utils/errors.js';

export const downloadEvidence = asyncHandler(async (req, res) => {
  const file = evidence.resolveEvidenceToken(req.params.token);
  const data = await evidence.readEvidence(file.key);
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.attachment(file.name);
  res.type(file.type);
  res.send(data);
});
