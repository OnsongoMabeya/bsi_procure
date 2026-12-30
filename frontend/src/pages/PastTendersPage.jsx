import { useEffect, useState } from 'react';
import Layout from '../components/Layout';
import { ProtectedFileLink } from '../components/ProtectedFile';
import { useAuth } from '../context/AuthContext';

const STATUS_LABELS = {
  PENDING_FEASIBILITY: 'Pending Feasibility',
  DOCUMENT_GATHERING: 'Document Gathering',
  ASSEMBLY: 'Assembly',
  SUBMITTED: 'Submitted',
  REJECTED: 'Rejected',
};

const STATUS_COLORS = {
  PENDING_FEASIBILITY: { background: '#fef3c7', color: '#92400e' },
  DOCUMENT_GATHERING: { background: '#dbeafe', color: '#1e40af' },
  ASSEMBLY: { background: '#e0e7ff', color: '#3730a3' },
  SUBMITTED: { background: '#dcfce7', color: '#166534' },
  REJECTED: { background: '#fee2e2', color: '#991b1b' },
};

export default function PastTendersPage() {
  const { user, token } = useAuth();
  const [tenders, setTenders] = useState([]);
  const [selected, setSelected] = useState(null);
  const [loading, setLoading] = useState(true);
  const [detailLoading, setDetailLoading] = useState(false);
  const [error, setError] = useState('');
  const [filters, setFilters] = useState({ search: '', status: '', from: '', to: '' });

  const fetchArchive = async (nextFilters = filters) => {
    setLoading(true);
    setError('');
    try {
      const params = new URLSearchParams();
      Object.entries(nextFilters).forEach(([key, value]) => {
        if (value) params.set(key, value);
      });
      const res = await fetch(`/api/tenders/archive?${params}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      setTenders(data);
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  };

  const openTender = async (id) => {
    setDetailLoading(true);
    setError('');
    try {
      const res = await fetch(`/api/tenders/${id}/archive-detail`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      setSelected(data);
    } catch (e) {
      setError(e.message);
    } finally {
      setDetailLoading(false);
    }
  };

  useEffect(() => { fetchArchive(); }, []);

  const clearFilters = () => {
    const empty = { search: '', status: '', from: '', to: '' };
    setFilters(empty);
    fetchArchive(empty);
  };

  return (
    <Layout title="Past Tenders">
      <div style={styles.filters}>
        <input
          style={{ ...styles.input, flex: 2 }}
          placeholder="Search tender, reference or procuring entity"
          value={filters.search}
          onChange={(e) => setFilters((f) => ({ ...f, search: e.target.value }))}
        />
        <select
          style={styles.input}
          value={filters.status}
          onChange={(e) => setFilters((f) => ({ ...f, status: e.target.value }))}
        >
          <option value="">All statuses</option>
          <option value="SUBMITTED">Submitted</option>
          <option value="REJECTED">Rejected</option>
          <option value="ASSEMBLY">Assembly</option>
          <option value="DOCUMENT_GATHERING">Document Gathering</option>
          <option value="PENDING_FEASIBILITY">Pending Feasibility</option>
        </select>
        <input style={styles.input} type="date" value={filters.from} onChange={(e) => setFilters((f) => ({ ...f, from: e.target.value }))} />
        <input style={styles.input} type="date" value={filters.to} onChange={(e) => setFilters((f) => ({ ...f, to: e.target.value }))} />
        <button style={styles.primaryButton} onClick={() => fetchArchive()}>Search</button>
        <button style={styles.secondaryButton} onClick={clearFilters}>Clear</button>
      </div>

      {error && <p style={styles.error}>{error}</p>}

      <div className="archive-layout" style={styles.layout}>
        <div className="archive-list" style={styles.list}>
          {loading ? (
            <p style={styles.muted}>Loading archive…</p>
          ) : tenders.length === 0 ? (
            <div style={styles.empty}>No archived tenders match these filters.</div>
          ) : tenders.map((tender) => (
            <button
              key={tender.id}
              style={{
                ...styles.tenderRow,
                ...(selected?.tender?.id === tender.id ? styles.tenderRowSelected : {}),
              }}
              onClick={() => openTender(tender.id)}
            >
              <div style={styles.tenderMain}>
                <strong style={styles.tenderName}>{tender.name}</strong>
                <span style={styles.muted}>{tender.procuring_entity} · {tender.reference_number}</span>
              </div>
              <div style={styles.tenderMeta}>
                <span style={{ ...styles.badge, ...STATUS_COLORS[tender.status] }}>
                  {STATUS_LABELS[tender.status] || tender.status}
                </span>
                <span style={styles.muted}>
                  {tender.createdAt ? new Date(tender.createdAt).toLocaleDateString() : ' '}
                </span>
              </div>
            </button>
          ))}
        </div>

        <div style={styles.detail}>
          {detailLoading ? (
            <p style={styles.muted}>Loading tender history…</p>
          ) : !selected ? (
            <div style={styles.empty}>Select a tender to view its complete history.</div>
          ) : <TenderHistory selected={selected} canViewAuditLog={['ADMIN', 'FL', 'INFO'].includes(user?.role)} />}
        </div>
      </div>
    </Layout>
  );
}

function TenderHistory({ selected, canViewAuditLog }) {
  const tender = selected.tender;
  const checklist = [...(selected.checklist || [])].sort((a, b) => (a.order_index || 0) - (b.order_index || 0));

  return (
    <div>
      <div style={styles.detailHeader}>
        <div>
          <h2 style={styles.detailTitle}>{tender.name}</h2>
          <p style={styles.muted}>{tender.procuring_entity} · Ref {tender.reference_number}</p>
        </div>
        <span style={{ ...styles.badge, ...STATUS_COLORS[tender.status] }}>
          {STATUS_LABELS[tender.status] || tender.status}
        </span>
      </div>

      <div style={styles.infoGrid}>
        <Info label="Deadline" value={new Date(tender.deadline).toLocaleString()} />
        <Info label="Submission type" value={tender.submission_type} />
        <Info label="Created by" value={tender.creator?.name || '—'} />
        <Info label="Feasibility approver" value={tender.approver?.name || '—'} />
        {tender.feasibility_notes && <Info label="Feasibility notes" value={tender.feasibility_notes} />}
        {tender.rejection_reason && <Info label="Rejection reason" value={tender.rejection_reason} />}
      </div>

      {tender.uploaded_document_name && (
        <ProtectedFileLink filePath={tender.uploaded_document_path} style={styles.documentLink}>
          View original tender document: {tender.uploaded_document_name}
        </ProtectedFileLink>
      )}

      <Section title={`Checklist (${checklist.length})`}>
        {checklist.length === 0 ? (
          <p style={styles.muted}>No checklist items recorded.</p>
        ) : (
          <div style={styles.tableWrap}>
            <table style={styles.table}>
              <thead>
                <tr><th style={styles.th}>Item</th><th style={styles.th}>Category</th><th style={styles.th}>Assignee</th><th style={styles.th}>Status</th></tr>
              </thead>
              <tbody>
                {checklist.map((item) => (
                  <tr key={item.id}>
                    <td style={styles.td}>{item.name}</td>
                    <td style={styles.td}>{item.category}</td>
                    <td style={styles.td}>{item.assignee?.name || 'Unassigned'}</td>
                    <td style={styles.td}>{item.status}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Section>

      <Section title={`Submissions (${selected.submissions?.length || 0})`}>
        {selected.submissions?.length ? selected.submissions.map((submission) => (
          <div key={submission.id} style={styles.historyRow}>
            <strong>{submission.submission_type} · {submission.method}</strong>
            <span style={styles.muted}>
              {new Date(submission.submitted_at).toLocaleString()} by {submission.submitter?.name || '—'}
            </span>
            {submission.notes && <span>{submission.notes}</span>}
          </div>
        )) : <p style={styles.muted}>No submission record.</p>}
      </Section>

      {canViewAuditLog && (
        <Section title={`Audit log (${selected.auditLog?.length || 0})`}>
          {selected.auditLog?.length ? selected.auditLog.map((log) => (
            <div key={log.id} style={styles.historyRow}>
              <strong>{log.action}</strong>
              <span style={styles.muted}>
                {log.user?.name || '—'} · {new Date(log.timestamp).toLocaleString()}
              </span>
              {log.metadata && <code style={styles.metadata}>{JSON.stringify(log.metadata)}</code>}
            </div>
          )) : <p style={styles.muted}>No audit entries.</p>}
        </Section>
      )}
    </div>
  );
}

function Section({ title, children }) {
  return (
    <section style={styles.section}>
      <h3 style={styles.sectionTitle}>{title}</h3>
      {children}
    </section>
  );
}

function Info({ label, value }) {
  return (
    <div style={styles.infoItem}>
      <span style={styles.infoLabel}>{label}</span>
      <strong style={styles.infoValue}>{value}</strong>
    </div>
  );
}

const styles = {
  filters: { display: 'flex', gap: 8, marginBottom: 16, flexWrap: 'wrap' },
  input: { flex: 1, minWidth: 150, padding: '9px 10px', border: '1px solid var(--border)', borderRadius: 6, background: '#fff' },
  primaryButton: { padding: '9px 16px', border: 'none', borderRadius: 6, background: 'var(--bsi-blue)', color: '#fff', fontWeight: 700 },
  secondaryButton: { padding: '9px 16px', border: '1px solid var(--border)', borderRadius: 6, background: '#fff' },
  error: { color: 'var(--red)', marginBottom: 12 },
  muted: { color: 'var(--text-muted)', fontSize: 12 },
  layout: { display: 'grid', gridTemplateColumns: 'minmax(260px, 340px) 1fr', gap: 16, alignItems: 'start' },
  list: { display: 'flex', flexDirection: 'column', gap: 8, maxHeight: 'calc(100vh - 220px)', overflowY: 'auto' },
  tenderRow: { width: '100%', textAlign: 'left', border: '1px solid var(--border)', borderRadius: 8, background: '#fff', padding: 12, cursor: 'pointer' },
  tenderRowSelected: { borderColor: 'var(--bsi-accent)', boxShadow: '0 0 0 2px rgba(45,162,229,.12)' },
  tenderMain: { display: 'flex', flexDirection: 'column', gap: 4 },
  tenderName: { color: 'var(--bsi-blue)', fontSize: 13 },
  tenderMeta: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 10 },
  badge: { display: 'inline-block', padding: '3px 9px', borderRadius: 99, fontSize: 11, fontWeight: 700 },
  detail: { background: '#fff', border: '1px solid var(--border)', borderRadius: 10, padding: 20, minHeight: 300 },
  empty: { textAlign: 'center', padding: 40, color: 'var(--text-muted)' },
  detailHeader: { display: 'flex', justifyContent: 'space-between', gap: 16, alignItems: 'start', marginBottom: 16 },
  detailTitle: { color: 'var(--bsi-blue)', fontSize: 18, marginBottom: 4 },
  infoGrid: { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 10, marginBottom: 16 },
  infoItem: { padding: 10, borderRadius: 7, background: 'var(--off-white)' },
  infoLabel: { display: 'block', color: 'var(--text-muted)', fontSize: 11, marginBottom: 4 },
  infoValue: { fontSize: 13 },
  documentLink: { display: 'inline-block', color: 'var(--bsi-accent)', fontWeight: 700, fontSize: 13, marginBottom: 16 },
  section: { borderTop: '1px solid var(--border)', paddingTop: 14, marginTop: 14 },
  sectionTitle: { color: 'var(--bsi-blue)', fontSize: 14, marginBottom: 10 },
  tableWrap: { overflowX: 'auto' },
  table: { width: '100%', borderCollapse: 'collapse', fontSize: 12 },
  th: { textAlign: 'left', padding: 8, borderBottom: '1px solid var(--border)', color: 'var(--text-muted)' },
  td: { padding: 8, borderBottom: '1px solid var(--border)' },
  historyRow: { display: 'flex', flexDirection: 'column', gap: 3, padding: '8px 0', borderBottom: '1px solid var(--border)', fontSize: 12 },
  metadata: { marginTop: 4, padding: 6, background: '#f8fafc', borderRadius: 4, overflowWrap: 'anywhere' },
};
