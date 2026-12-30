import { Router } from 'express';
import { Op, Sequelize } from 'sequelize';
import { authMiddleware, requireRole } from '../middleware/auth.js';
import { uploadTenderDoc, uploadChecklistDoc } from '../middleware/upload.js';
import Tender from '../models/Tender.js';
import User from '../models/User.js';
import ChecklistItem from '../models/ChecklistItem.js';
import AuditLog from '../models/AuditLog.js';
import Submission from '../models/Submission.js';
import { convertDocxToPdf, isDocx } from '../utils/convertDocxToPdf.js';
import { sendFeasibilityNotification } from '../services/alertService.js';

const VALID_ROLES = ['FL', 'FIN', 'TECH', 'INFO', 'IT', 'HOT', 'ADMIN', 'GM', ''];

function normalizeRole(value) {
  if (!value || typeof value !== 'string') return null;
  const roles = value.split(/[,;\s]+/).map(r => r.trim().toUpperCase()).filter(Boolean);
  const valid = roles.filter(r => VALID_ROLES.includes(r));
  const unique = [...new Set(valid)];
  return unique.length ? unique.join(',') : null;
}

const router = Router();

router.use(authMiddleware);

const CAN_CREATE = ['GM', 'HOT', 'CEO', 'ADMIN'];
const CAN_APPROVE = ['GM', 'HOT'];
const CAN_REVIEW = ['FL', 'INFO', 'ADMIN'];
const CAN_SEE_FULL_CHECKLIST = ['CEO', 'GM', 'FL', 'INFO', 'ADMIN'];

function canReview(user) {
  return CAN_REVIEW.includes(user?.role);
}

function canSeeFullChecklist(user) {
  return CAN_SEE_FULL_CHECKLIST.includes(user?.role);
}

function parseRoleList(value) {
  if (!value || typeof value !== 'string') return [];
  return value.split(/[,;\s]+/).map(r => r.trim().toUpperCase()).filter(Boolean);
}

function webPath(absPath) {
  if (!absPath) return absPath;
  return absPath.replace(/^(.*[\\/])?uploads[\\/]/, 'uploads/').replace(/\\/g, '/');
}

function isSuggestedForUser(item, user) {
  return parseRoleList(item?.suggested_assignee_role).includes(user?.role);
}

function checklistWhere(user) {
  if (canSeeFullChecklist(user)) return {};
  const role = user.role.toLowerCase();
  return {
    [Op.or]: [
      { assigned_to: user.id },
      Sequelize.where(
        Sequelize.fn('CONCAT', ',', Sequelize.fn('REPLACE', Sequelize.fn('LOWER', Sequelize.col('suggested_assignee_role')), ' ', ''), ','),
        { [Op.like]: `%,${role},%` }
      ),
    ],
  };
}

// ── List tenders ──────────────────────────────────────────────────────────────
router.get('/', async (req, res) => {
  try {
    const where = { is_archived: false };
    const tenders = await Tender.findAll({
      where,
      order: [['created_at', 'DESC']],
      include: [
        { model: User, as: 'creator', attributes: ['id', 'name', 'role'] },
        { model: User, as: 'approver', attributes: ['id', 'name', 'role'] },
      ],
    });
    res.json(tenders);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ── My Tasks: assigned items across active tenders ────────────────────────────
router.get('/my-tasks', async (req, res) => {
  try {
    const activeStatuses = ['PENDING_FEASIBILITY', 'DOCUMENT_GATHERING', 'ASSEMBLY', 'SUBMITTED'];
    const where = {
      status: { [Op.in]: activeStatuses },
      is_archived: false,
    };
    if (!canSeeFullChecklist(req.user)) {
      where.checklist_confirmed = true;
    }
    const items = await ChecklistItem.findAll({
      where: checklistWhere(req.user),
      include: [
        { model: Tender, as: 'tender', where, attributes: ['id', 'name', 'reference_number', 'procuring_entity', 'deadline', 'status'] },
        { model: User, as: 'assignee', attributes: ['id', 'name', 'role'] },
        { model: User, as: 'uploader', attributes: ['id', 'name', 'role'] },
      ],
      order: [
        ['tender', 'deadline', 'ASC'],
        ['order_index', 'ASC'],
      ],
    });
    res.json(items);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ── Document library: all uploaded docs across active tenders ───────────────
router.get('/documents', async (req, res) => {
  try {
    const activeStatuses = ['PENDING_FEASIBILITY', 'DOCUMENT_GATHERING', 'ASSEMBLY', 'SUBMITTED'];
    const where = { status: { [Op.in]: activeStatuses }, is_archived: false };

    const tenders = await Tender.findAll({
      where,
      attributes: ['id', 'name', 'reference_number', 'procuring_entity', 'deadline', 'status'],
      include: [
        { model: User, as: 'creator', attributes: ['id', 'name', 'role'] },
      ],
      order: [['deadline', 'ASC']],
    });

    const checklistItems = await ChecklistItem.findAll({
      where: { uploaded_document_path: { [Op.ne]: null } },
      include: [
        { model: Tender, as: 'tender', where, attributes: ['id', 'name', 'reference_number', 'procuring_entity', 'deadline', 'status'] },
        { model: User, as: 'uploader', attributes: ['id', 'name', 'role'] },
        { model: User, as: 'assignee', attributes: ['id', 'name', 'role'] },
      ],
      order: [['uploaded_at', 'DESC']],
    });

    const docs = [];

    for (const tender of tenders) {
      if (tender.uploaded_document_path) {
        docs.push({
          id: `tender-${tender.id}`,
          type: 'tender',
          tender: { id: tender.id, name: tender.name, reference_number: tender.reference_number, procuring_entity: tender.procuring_entity, deadline: tender.deadline, status: tender.status },
          name: tender.uploaded_document_name,
          path: tender.uploaded_document_path,
          status: 'UPLOADED',
          category: 'Tender Document',
          itemName: 'Original Tender Document',
          uploadedAt: tender.created_at,
          uploader: tender.creator,
        });
      }
    }

    for (const item of checklistItems) {
      docs.push({
        id: `item-${item.id}`,
        type: 'checklist_item',
        tender: item.tender,
        name: item.uploaded_document_name,
        path: item.uploaded_document_path,
        status: item.status,
        category: item.category,
        itemName: item.name,
        uploadedAt: item.uploaded_at,
        uploader: item.uploader,
        assignee: item.assignee,
      });
    }

    docs.sort((a, b) => new Date(b.uploadedAt) - new Date(a.uploadedAt));
    res.json(docs);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ── Past tenders archive ──────────────────────────────────────────────────────
router.get('/archive', requireRole('CEO', 'GM', 'FL', 'INFO', 'HOT', 'ADMIN'), async (req, res) => {
  try {
    const { search = '', status = '', from = '', to = '' } = req.query;
    const where = {
      [Op.or]: [
        { status: { [Op.in]: ['SUBMITTED', 'REJECTED'] } },
        { is_archived: true },
      ],
    };

    if (search.trim()) {
      where[Op.and] = [
        ...(where[Op.and] || []),
        {
          [Op.or]: [
            { name: { [Op.like]: `%${search.trim()}%` } },
            { reference_number: { [Op.like]: `%${search.trim()}%` } },
            { procuring_entity: { [Op.like]: `%${search.trim()}%` } },
          ],
        },
      ];
    }
    if (status) {
      where[Op.and] = [
        ...(where[Op.and] || []),
        { status },
      ];
    }
    if (from || to) {
      const dateWhere = {};
      if (from) dateWhere[Op.gte] = new Date(`${from}T00:00:00`);
      if (to) dateWhere[Op.lte] = new Date(`${to}T23:59:59`);
      where.created_at = dateWhere;
    }

    const tenders = await Tender.findAll({
      where,
      order: [['created_at', 'DESC']],
      include: [
        { model: User, as: 'creator', attributes: ['id', 'name', 'role'] },
        { model: User, as: 'approver', attributes: ['id', 'name', 'role'] },
        { model: Submission, as: 'submissions', attributes: ['id', 'submission_type', 'method', 'submitted_at', 'file_name', 'notes'] },
      ],
    });
    res.json(tenders);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.get('/:id/archive-detail', requireRole('CEO', 'GM', 'FL', 'INFO', 'HOT', 'ADMIN'), async (req, res) => {
  try {
    const tender = await Tender.findByPk(req.params.id, {
      include: [
        { model: User, as: 'creator', attributes: ['id', 'name', 'role'] },
        { model: User, as: 'approver', attributes: ['id', 'name', 'role'] },
        {
          model: ChecklistItem,
          as: 'checklistItems',
          include: [
            { model: User, as: 'assignee', attributes: ['id', 'name', 'role'] },
            { model: User, as: 'uploader', attributes: ['id', 'name', 'role'] },
          ],
          order: [['order_index', 'ASC']],
        },
        {
          model: Submission,
          as: 'submissions',
          include: [{ model: User, as: 'submitter', attributes: ['id', 'name', 'role'] }],
        },
      ],
    });
    if (!tender) return res.status(404).json({ error: 'Tender not found' });

    const auditLog = ['ADMIN', 'FL', 'INFO'].includes(req.user.role)
      ? await AuditLog.findAll({
        where: { tender_id: tender.id },
        include: [{ model: User, as: 'user', attributes: ['id', 'name', 'role'] }],
        order: [['timestamp', 'DESC']],
        limit: 500,
      })
      : [];

    res.json({ tender, checklist: tender.checklistItems || [], submissions: tender.submissions || [], auditLog });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ── Get single tender ─────────────────────────────────────────────────────────
router.get('/:id', async (req, res) => {
  try {
    const tender = await Tender.findByPk(req.params.id, {
      include: [
        { model: User, as: 'creator', attributes: ['id', 'name', 'role'] },
        { model: User, as: 'approver', attributes: ['id', 'name', 'role'] },
      ],
    });
    if (!tender) return res.status(404).json({ error: 'Tender not found' });
    res.json(tender);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ── Create tender ─────────────────────────────────────────────────────────────
router.post('/', requireRole(...CAN_CREATE), (req, res) => {
  uploadTenderDoc(req, res, async (err) => {
    if (err) return res.status(400).json({ error: err.message });

    const { name, reference_number, procuring_entity, deadline, submission_type } = req.body;

    if (!name || !reference_number || !procuring_entity || !deadline || !submission_type) {
      return res.status(400).json({ error: 'All fields are required' });
    }

    try {
      const tenderData = {
        name,
        reference_number,
        procuring_entity,
        deadline: new Date(deadline),
        submission_type,
        uploaded_document_path: req.file ? webPath(req.file.path) : null,
        uploaded_document_name: req.file ? req.file.originalname : null,
        uploaded_by: req.user.id,
        status: 'PENDING_FEASIBILITY',
      };

      if (req.file && isDocx(req.file.path)) {
        try {
          const convertedPath = await convertDocxToPdf(req.file.path, path.join(path.dirname(req.file.path), 'converted'));
          tenderData.converted_document_path = webPath(convertedPath);
          tenderData.converted_document_name = path.basename(convertedPath);
        } catch (convErr) {
          console.error('DOCX to PDF conversion failed:', convErr.message);
        }
      }

      const tender = await Tender.create(tenderData);
      res.status(201).json(tender);
    } catch (dbErr) {
      res.status(500).json({ error: dbErr.message });
    }
  });
});

// ── Feasibility decision ──────────────────────────────────────────────────────
router.patch('/:id/feasibility', requireRole(...CAN_APPROVE), async (req, res) => {
  const { decision, notes } = req.body;

  if (!['approve', 'reject'].includes(decision)) {
    return res.status(400).json({ error: 'decision must be "approve" or "reject"' });
  }
  if (decision === 'reject' && !notes?.trim()) {
    return res.status(400).json({ error: 'Rejection reason is required' });
  }

  try {
    const tender = await Tender.findByPk(req.params.id);
    if (!tender) return res.status(404).json({ error: 'Tender not found' });

    if (tender.status !== 'PENDING_FEASIBILITY') {
      return res.status(400).json({ error: 'Tender is not pending feasibility review' });
    }

    if (decision === 'approve') {
      await tender.update({
        status: 'DOCUMENT_GATHERING',
        feasibility_approved_by: req.user.id,
        feasibility_approved_at: new Date(),
        feasibility_notes: notes || null,
      });
    } else {
      await tender.update({
        status: 'REJECTED',
        feasibility_approved_by: req.user.id,
        feasibility_approved_at: new Date(),
        rejection_reason: notes,
      });
    }

    sendFeasibilityNotification(tender.id, decision, req.user.id, decision === 'approve' ? notes : '', decision === 'reject' ? notes : '');

    const updated = await Tender.findByPk(req.params.id, {
      include: [
        { model: User, as: 'creator', attributes: ['id', 'name', 'role'] },
        { model: User, as: 'approver', attributes: ['id', 'name', 'role'] },
      ],
    });
    res.json(updated);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ── Replace uploaded document (creator or ADMIN) ─────────────────────────────
router.patch('/:id/document', requireRole('ADMIN', 'FL', 'INFO'), (req, res) => {
  uploadTenderDoc(req, res, async (err) => {
    if (err) return res.status(400).json({ error: err.message });
    if (!req.file) return res.status(400).json({ error: 'No document uploaded' });

    try {
      const tender = await Tender.findByPk(req.params.id);
      if (!tender) return res.status(404).json({ error: 'Tender not found' });
      if (req.user.role !== 'ADMIN' && tender.uploaded_by !== req.user.id) {
        return res.status(403).json({ error: 'Only the creator or ADMIN can replace the document' });
      }
      await tender.update({
        uploaded_document_path: webPath(req.file.path),
        uploaded_document_name: req.file.originalname,
      });
      res.json({ message: 'Document replaced', uploaded_document_name: req.file.originalname });
    } catch (dbErr) {
      res.status(500).json({ error: dbErr.message });
    }
  });
});

// ── Get checklist ─────────────────────────────────────────────────────────────
router.get('/:id/checklist', async (req, res) => {
  try {
    const tender = await Tender.findByPk(req.params.id);
    if (!tender) return res.status(404).json({ error: 'Tender not found' });
    if (!canSeeFullChecklist(req.user) && !tender.checklist_confirmed) {
      return res.json([]);
    }
    const items = await ChecklistItem.findAll({
      where: { tender_id: req.params.id, ...checklistWhere(req.user) },
      include: [
        { model: User, as: 'assignee', attributes: ['id', 'name', 'role'] },
        { model: User, as: 'uploader', attributes: ['id', 'name', 'role'] },
      ],
      order: [['order_index', 'ASC']],
    });
    res.json(items);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ── Add checklist item manually ───────────────────────────────────────────────
router.post('/:id/checklist', requireRole('FL', 'INFO', 'ADMIN'), async (req, res) => {
  const { name, category, is_form, form_reference, notes, suggested_assignee_role, assigned_to } = req.body;
  if (!name) return res.status(400).json({ error: 'name is required' });
  try {
    const count = await ChecklistItem.count({ where: { tender_id: req.params.id } });
    const item = await ChecklistItem.create({
      tender_id: req.params.id,
      name,
      category: category || 'other',
      is_form: is_form || false,
      form_reference: form_reference || null,
      notes: notes || null,
      suggested_assignee_role: normalizeRole(suggested_assignee_role),
      assigned_to: assigned_to || null,
      order_index: count,
    });
    res.status(201).json(item);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ── Confirm checklist (FL or INFO) ────────────────────────────────────────────
router.patch('/:id/checklist/confirm', requireRole('FL', 'INFO', 'ADMIN'), async (req, res) => {
  try {
    const tender = await Tender.findByPk(req.params.id);
    if (!tender) return res.status(404).json({ error: 'Tender not found' });
    const count = await ChecklistItem.count({ where: { tender_id: req.params.id } });
    if (count === 0) return res.status(400).json({ error: 'Cannot confirm an empty checklist' });
    await tender.update({ checklist_confirmed: true });
    res.json({ message: 'Checklist confirmed', checklist_confirmed: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ── Edit checklist item ───────────────────────────────────────────────────────
router.patch('/:id/checklist/:itemId', requireRole('FL', 'INFO', 'ADMIN'), async (req, res) => {
  try {
    const item = await ChecklistItem.findOne({ where: { id: req.params.itemId, tender_id: req.params.id } });
    if (!item) return res.status(404).json({ error: 'Checklist item not found' });
    const { name, category, is_form, form_reference, notes, suggested_assignee_role, assigned_to } = req.body;
    await item.update({ name, category, is_form, form_reference, notes, suggested_assignee_role: normalizeRole(suggested_assignee_role), assigned_to });
    res.json(item);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ── Delete checklist item ─────────────────────────────────────────────────────
router.delete('/:id/checklist/:itemId', requireRole('FL', 'INFO', 'ADMIN'), async (req, res) => {
  try {
    const item = await ChecklistItem.findOne({ where: { id: req.params.itemId, tender_id: req.params.id } });
    if (!item) return res.status(404).json({ error: 'Checklist item not found' });
    await item.destroy();
    res.json({ message: 'Item deleted' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ── Upload/replace checklist item document ────────────────────────────────────
router.post('/:id/checklist/:itemId/upload', (req, res) => {
  uploadChecklistDoc(req, res, async (err) => {
    if (err) return res.status(400).json({ error: err.message });
    if (!req.file) return res.status(400).json({ error: 'No document uploaded' });
    try {
      const tender = await Tender.findByPk(req.params.id);
      if (!tender) return res.status(404).json({ error: 'Tender not found' });
      if (!canSeeFullChecklist(req.user) && !tender.checklist_confirmed) {
        return res.status(403).json({ error: 'Checklist has not been confirmed yet' });
      }
      const item = await ChecklistItem.findOne({ where: { id: req.params.itemId, tender_id: req.params.id, ...checklistWhere(req.user) } });
      if (!item) return res.status(404).json({ error: 'Checklist item not found' });
      if (!canSeeFullChecklist(req.user) && item.assigned_to !== req.user.id && !isSuggestedForUser(item, req.user)) {
        return res.status(403).json({ error: 'This item is not assigned or suggested for you' });
      }
      await item.update({
        uploaded_document_path: webPath(req.file.path),
        uploaded_document_name: req.file.originalname,
        uploaded_by: req.user.id,
        uploaded_at: new Date(),
        status: 'UPLOADED',
      });
      const updated = await ChecklistItem.findByPk(item.id, {
        include: [
          { model: User, as: 'assignee', attributes: ['id', 'name', 'role'] },
          { model: User, as: 'uploader', attributes: ['id', 'name', 'role'] },
        ],
      });
      res.json(updated);
    } catch (dbErr) {
      res.status(500).json({ error: dbErr.message });
    }
  });
});

// ── Start working on item ─────────────────────────────────────────────────────
router.patch('/:id/checklist/:itemId/start', async (req, res) => {
  try {
    const tender = await Tender.findByPk(req.params.id);
    if (!tender) return res.status(404).json({ error: 'Tender not found' });
    if (!canSeeFullChecklist(req.user) && !tender.checklist_confirmed) {
      return res.status(403).json({ error: 'Checklist has not been confirmed yet' });
    }
    const item = await ChecklistItem.findOne({ where: { id: req.params.itemId, tender_id: req.params.id, ...checklistWhere(req.user) } });
    if (!item) return res.status(404).json({ error: 'Checklist item not found' });
    if (!canSeeFullChecklist(req.user) && item.assigned_to !== req.user.id && !isSuggestedForUser(item, req.user)) {
      return res.status(403).json({ error: 'This item is not assigned or suggested for you' });
    }
    if (!['PENDING', 'REJECTED'].includes(item.status)) {
      return res.status(400).json({ error: `Cannot start an item that is ${item.status}` });
    }
    await item.update({ status: 'IN_PROGRESS' });
    res.json(item);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ── Mark item as uploaded (no file) ───────────────────────────────────────────
router.patch('/:id/checklist/:itemId/submit', async (req, res) => {
  try {
    const tender = await Tender.findByPk(req.params.id);
    if (!tender) return res.status(404).json({ error: 'Tender not found' });
    if (!canSeeFullChecklist(req.user) && !tender.checklist_confirmed) {
      return res.status(403).json({ error: 'Checklist has not been confirmed yet' });
    }
    const item = await ChecklistItem.findOne({ where: { id: req.params.itemId, tender_id: req.params.id, ...checklistWhere(req.user) } });
    if (!item) return res.status(404).json({ error: 'Checklist item not found' });
    if (!canSeeFullChecklist(req.user) && item.assigned_to !== req.user.id && !isSuggestedForUser(item, req.user)) {
      return res.status(403).json({ error: 'This item is not assigned or suggested for you' });
    }
    await item.update({ status: 'UPLOADED' });
    res.json(item);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ── Approve item (FL / INFO / ADMIN) ───────────────────────────────────────────
router.patch('/:id/checklist/:itemId/approve', requireRole(...CAN_REVIEW), async (req, res) => {
  try {
    const item = await ChecklistItem.findOne({ where: { id: req.params.itemId, tender_id: req.params.id } });
    if (!item) return res.status(404).json({ error: 'Checklist item not found' });
    if (item.status !== 'UPLOADED') return res.status(400).json({ error: 'Only uploaded items can be approved' });
    await item.update({ status: 'APPROVED', reviewer_notes: req.body.reviewer_notes || null });
    res.json(item);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ── Reject item (FL / INFO / ADMIN) ────────────────────────────────────────────
router.patch('/:id/checklist/:itemId/reject', requireRole(...CAN_REVIEW), async (req, res) => {
  try {
    const { reviewer_notes } = req.body;
    if (!reviewer_notes?.trim()) return res.status(400).json({ error: 'Reviewer notes are required when rejecting' });
    const item = await ChecklistItem.findOne({ where: { id: req.params.itemId, tender_id: req.params.id } });
    if (!item) return res.status(404).json({ error: 'Checklist item not found' });
    if (!['UPLOADED', 'APPROVED'].includes(item.status)) return res.status(400).json({ error: 'Only uploaded or approved items can be rejected' });
    await item.update({ status: 'REJECTED', reviewer_notes });
    res.json(item);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ── Archive tender (ADMIN only) ───────────────────────────────────────────────
router.patch('/:id/archive', requireRole('ADMIN'), async (req, res) => {
  try {
    const tender = await Tender.findByPk(req.params.id);
    if (!tender) return res.status(404).json({ error: 'Tender not found' });
    await tender.update({ is_archived: true });
    res.json({ message: 'Tender archived' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

export default router;
