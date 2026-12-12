// Files shared inside the team (progress evidence, team chat). Stored outside the public /uploads
// folder and only served through routes that check the signed-in user's access.
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');

const ROOT = path.join(__dirname, '..', 'private_uploads');
const IMAGE = ['.png', '.jpg', '.jpeg', '.gif', '.webp'];
const FILES = ['.pdf', '.doc', '.docx', '.xls', '.xlsx', '.ppt', '.pptx', '.txt', '.csv', '.zip', '.rar', '.fig', '.psd', '.ai', '.sketch'];
const ALLOWED = [...IMAGE, ...FILES];
const MAX_FILES = 5;
const MAX_SIZE = 15 * 1024 * 1024;

const uploader = (folder) => {
  const dir = path.join(ROOT, folder);
  fs.mkdirSync(dir, { recursive: true });
  const upload = multer({
    storage: multer.diskStorage({
      destination: (req, file, cb) => cb(null, dir),
      filename: (req, file, cb) => cb(null, `${Date.now()}-${crypto.randomBytes(8).toString('hex')}${path.extname(file.originalname).toLowerCase()}`),
    }),
    limits: { fileSize: MAX_SIZE, files: MAX_FILES },
    fileFilter: (req, file, cb) => {
      const ok = ALLOWED.includes(path.extname(file.originalname).toLowerCase());
      cb(ok ? null : new Error(`File type not allowed: ${file.originalname}`), ok);
    },
  }).array('files', MAX_FILES);
  // Turn multer errors into a clean 400
  return (req, res, next) => upload(req, res, (err) => {
    if (!err) return next();
    const msg = err.code === 'LIMIT_FILE_SIZE' ? 'Each file must be 15 MB or smaller.'
      : err.code === 'LIMIT_FILE_COUNT' || err.code === 'LIMIT_UNEXPECTED_FILE' ? `You can attach up to ${MAX_FILES} files.`
      : err.message;
    res.status(400).json({ success: false, message: msg });
  });
};

// multer file -> stored attachment record
const toAttachment = (folder) => (f) => ({
  name: f.originalname.slice(0, 200),
  stored: `${folder}/${f.filename}`,
  size: f.size,
  mime: f.mimetype,
  kind: IMAGE.includes(path.extname(f.originalname).toLowerCase()) ? 'image' : 'file',
});

// Stream a stored attachment after access has been checked by the caller
const sendAttachment = (res, att, inline) => {
  const full = path.join(ROOT, att.stored);
  if (!full.startsWith(ROOT) || !fs.existsSync(full)) return res.status(404).json({ success: false, message: 'File not found' });
  res.setHeader('Content-Type', att.mime || 'application/octet-stream');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  const disp = inline && att.kind === 'image' ? 'inline' : 'attachment';
  res.setHeader('Content-Disposition', `${disp}; filename*=UTF-8''${encodeURIComponent(att.name)}`);
  fs.createReadStream(full).pipe(res);
};

const removeFiles = (atts = []) => atts.forEach((a) => { try { fs.unlinkSync(path.join(ROOT, a.stored)); } catch {} });

module.exports = { uploader, toAttachment, sendAttachment, removeFiles, MAX_FILES };
