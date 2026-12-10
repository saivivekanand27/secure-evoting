import multer from 'multer';
import type { Request, Response, NextFunction } from 'express';
import { UPLOAD } from '../config/constants.js';
import { ValidationError } from '../utils/errors.js';

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: UPLOAD.MAX_FILE_SIZE, files: 1, fields: 10 },
  fileFilter: (_req, file, callback) => {
    if (file.fieldname !== UPLOAD.FIELD_NAME) {
      callback(new ValidationError('Unexpected field name; use "photo"'));
      return;
    }
    callback(null, true);
  },
});

export const photoUpload = upload.single(UPLOAD.FIELD_NAME);

export function multerErrorHandler(err: unknown, _req: Request, _res: Response, next: NextFunction): void {
  if (err instanceof multer.MulterError) {
    if (err.code === 'LIMIT_FILE_SIZE') {
      next(new ValidationError('Photo must be no larger than 2 MB'));
      return;
    }
    if (err.code === 'LIMIT_UNEXPECTED_FILE') {
      next(new ValidationError('Expected a single multipart field named "photo"'));
      return;
    }
    next(new ValidationError(`Invalid upload: ${err.code}`));
    return;
  }
  if (err instanceof ValidationError) {
    next(err);
    return;
  }
  next(err);
}
