import fs from 'fs/promises';
import path from 'path';
import { fileURLToPath } from 'url';
import { Router } from 'express';
import { authMiddleware } from '../middleware/auth.js';
import UserDocument from '../models/UserDocument.js';

const router = Router();
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const uploadsRoot = path.resolve(__dirname, '..', 'uploads');

router.get('/', authMiddleware, async (req, res) => {
  try {
    const requestedPath = String(req.query.path || '').replace(/\\/g, '/').replace(/^\/+/, '');
    if (!requestedPath.startsWith('uploads/') || requestedPath.split('/').some((part) => part.startsWith('.'))) {
      return res.status(400).json({ error: 'Invalid file path' });
    }

    const absolutePath = path.resolve(uploadsRoot, requestedPath.slice('uploads/'.length));
    const resolvedUploadsRoot = await fs.realpath(uploadsRoot);
    const resolvedFilePath = await fs.realpath(absolutePath);
    const relativePath = path.relative(resolvedUploadsRoot, resolvedFilePath);
    if (!relativePath || relativePath.startsWith('..') || path.isAbsolute(relativePath)) {
      return res.status(400).json({ error: 'Invalid file path' });
    }

    if (relativePath.split(path.sep)[0] === 'user_documents') {
      const document = await UserDocument.findOne({ where: { file_path: requestedPath } });
      if (!document) return res.status(404).json({ error: 'File not found' });
      if (document.owner_id !== req.user.id && req.user.role !== 'ADMIN') {
        return res.status(403).json({ error: 'You cannot access this personal document' });
      }
    }

    const stats = await fs.stat(resolvedFilePath);
    if (!stats.isFile()) return res.status(404).json({ error: 'File not found' });

    const extension = path.extname(resolvedFilePath).toLowerCase();
    const inlineTypes = new Set(['.pdf', '.jpg', '.jpeg', '.png']);
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    if (inlineTypes.has(extension)) {
      res.type(extension);
      res.setHeader('Content-Disposition', 'inline');
    } else {
      res.attachment(path.basename(resolvedFilePath));
    }
    res.sendFile(resolvedFilePath, (error) => {
      if (error && !res.headersSent) {
        res.status(error.statusCode || 500).json({ error: 'Unable to read requested file' });
      }
    });
  } catch (error) {
    if (error.code === 'ENOENT') return res.status(404).json({ error: 'File not found' });
    console.error('File download failed:', error.message);
    res.status(500).json({ error: 'Unable to read requested file' });
  }
});

export default router;
