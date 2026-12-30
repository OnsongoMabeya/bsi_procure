import path from 'path';
import { fileURLToPath } from 'url';
import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import sequelize from './config/database.js';
import authRoutes from './routes/auth.js';
import userRoutes from './routes/users.js';
import tenderRoutes from './routes/tenders.js';
import companyProfileRoutes from './routes/companyProfile.js';
import companyDocumentsRoutes from './routes/companyDocuments.js';
import myDocumentsRoutes from './routes/myDocuments.js';
import formsRoutes from './routes/forms.js';
import aiRoutes from './routes/ai.js';
import auditLogRoutes from './routes/auditLog.js';
import assemblyRoutes from './routes/assembly.js';
import submissionRoutes from './routes/submission.js';
import notificationRoutes from './routes/notifications.js';
import fileRoutes from './routes/files.js';
import { startDeadlineReminderScheduler, startDocumentExpiryScheduler } from './services/alertService.js';
import User from './models/User.js';
import Tender from './models/Tender.js';
import ChecklistItem from './models/ChecklistItem.js';
import CompanyProfile from './models/CompanyProfile.js';
import CompanyProfileVersion from './models/CompanyProfileVersion.js';
import Director from './models/Director.js';
import CompanyDocument from './models/CompanyDocument.js';
import CompanyDocumentVersion from './models/CompanyDocumentVersion.js';
import UserDocument from './models/UserDocument.js';
import FormTemplate from './models/FormTemplate.js';
import AuditLog from './models/AuditLog.js';
import Submission from './models/Submission.js';
import Notification from './models/Notification.js';

User.hasMany(Notification, { foreignKey: 'user_id', as: 'notifications' });
Notification.belongsTo(User, { foreignKey: 'user_id', as: 'user' });

User.hasMany(Tender, { foreignKey: 'uploaded_by', as: 'createdTenders' });
Tender.belongsTo(User, { foreignKey: 'uploaded_by', as: 'creator' });
Tender.belongsTo(User, { foreignKey: 'feasibility_approved_by', as: 'approver' });
Tender.hasMany(ChecklistItem, { foreignKey: 'tender_id', as: 'checklistItems' });
ChecklistItem.belongsTo(Tender, { foreignKey: 'tender_id', as: 'tender' });
ChecklistItem.belongsTo(User, { foreignKey: 'assigned_to', as: 'assignee' });
ChecklistItem.belongsTo(User, { foreignKey: 'uploaded_by', as: 'uploader' });

CompanyProfileVersion.belongsTo(User, { foreignKey: 'uploaded_by', as: 'uploader' });
CompanyProfile.hasMany(Director, { foreignKey: 'company_profile_id', as: 'directors' });
Director.belongsTo(CompanyProfile, { foreignKey: 'company_profile_id', as: 'companyProfile' });

CompanyDocument.hasMany(CompanyDocumentVersion, { foreignKey: 'company_document_id', as: 'versions' });
CompanyDocumentVersion.belongsTo(CompanyDocument, { foreignKey: 'company_document_id', as: 'document' });
CompanyDocument.belongsTo(User, { foreignKey: 'uploaded_by', as: 'uploader' });
CompanyDocumentVersion.belongsTo(User, { foreignKey: 'uploaded_by', as: 'uploader' });
UserDocument.belongsTo(User, { foreignKey: 'owner_id', as: 'owner' });
ChecklistItem.hasOne(FormTemplate, { foreignKey: 'checklist_item_id', as: 'formTemplate' });
FormTemplate.belongsTo(ChecklistItem, { foreignKey: 'checklist_item_id', as: 'checklistItem' });
FormTemplate.belongsTo(User, { foreignKey: 'uploaded_by', as: 'uploader' });

User.hasMany(AuditLog, { foreignKey: 'user_id', as: 'auditLogs' });
AuditLog.belongsTo(User, { foreignKey: 'user_id', as: 'user' });

Tender.hasMany(Submission, { foreignKey: 'tender_id', as: 'submissions' });
Submission.belongsTo(Tender, { foreignKey: 'tender_id', as: 'tender' });
Submission.belongsTo(User, { foreignKey: 'submitted_by', as: 'submitter' });

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.join(__dirname, '.env') });

const app = express();
const PORT = process.env.PORT || 5005;

app.set('trust proxy', 1);
app.disable('x-powered-by');
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  next();
});
app.use(cors({ origin: process.env.FRONTEND_URL || 'http://localhost:3005' }));
app.use(express.json({ limit: '1mb' }));

app.get('/api/health', async (req, res) => {
  let dbStatus = 'ok';
  try {
    await sequelize.authenticate();
  } catch (err) {
    dbStatus = `error: ${err.message}`;
  }
  res.status(dbStatus === 'ok' ? 200 : 503)
    .json({ status: dbStatus === 'ok' ? 'ok' : 'error', message: 'BSI Procurement API', db: dbStatus });
});

app.use('/api/auth', authRoutes);
app.use('/api/users', userRoutes);
app.use('/api/tenders', tenderRoutes);
app.use('/api/tenders', assemblyRoutes);
app.use('/api/tenders', submissionRoutes);
app.use('/api/company-profile', companyProfileRoutes);
app.use('/api/company-documents', companyDocumentsRoutes);
app.use('/api/my-documents', myDocumentsRoutes);
app.use('/api/forms', formsRoutes);
app.use('/api/ai', aiRoutes);
app.use('/api/audit-log', auditLogRoutes);
app.use('/api/submissions', submissionRoutes);
app.use('/api/notifications', notificationRoutes);
app.use('/api/files', fileRoutes);

sequelize.sync({ alter: true })
  .then(() => {
    console.log('Database synced');
    startDeadlineReminderScheduler();
    startDocumentExpiryScheduler();
  })
  .catch((err) => console.error('DB sync error:', err.message));

app.listen(PORT, () => {
  console.log(`Backend listening on http://localhost:${PORT}`);
});
