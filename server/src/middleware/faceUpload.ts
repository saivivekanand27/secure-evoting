import multer from 'multer';
import type { Request, Response, NextFunction } from 'express';
import { ValidationError } from '../utils/errors.js';

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 2 * 1024 * 1024, files: 15, fields: 10 },
  fileFilter: (_req, file, callback) => {
    if (file.fieldname !== 'frames') {
      callback(new ValidationError('Unexpected field name; use "frames"'));
      return;
    }
    callback(null, true);
  },
});

export const faceFrameUpload = upload.array('frames', 15);

export function faceMulterErrorHandler(err: unknown, _req: Request, _res: Response, next: NextFunction): void {
  if (err instanceof multer.MulterError) {
    if (err.code === 'LIMIT_FILE_SIZE') return next(new ValidationError('Each frame must be no larger than 2 MB'));
    if (err.code === 'LIMIT_FILE_COUNT') return next(new ValidationError('No more than 15 frames are allowed'));
    if (err.code === 'LIMIT_UNEXPECTED_FILE') return next(new ValidationError('Expected multipart field "frames"'));
    return next(new ValidationError(`Invalid upload: ${err.code}`));
  }
  next(err);
}
