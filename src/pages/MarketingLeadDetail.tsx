import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Bell, Check, ChevronDown, Flag, Info, MessageSquareText, Pencil, Phone, Plus, Search, Send, SlidersHorizontal, UserRound, type LucideIcon } from 'lucide-react';
import callLogsService, { type CallLogDTO } from '../services/api/callLogsService';
import crmService from '../services/api/crmService';
import integrationsService from '../services/api/integrationsService';
import leadActivityService from '../services/api/leadActivityService';
import { notificationApiService } from '../services/api/notificationService';
import { reminderNotificationService } from '../services/reminderNotificationService';
import { seenLead } from '../services/savedLeads';
import { PAYMENT, saveLeadEdits, type LeadValues } from '../services/saveLeadEdits';
import { CANONICAL_LEAD_STATUSES, LEAD_CATEGORIES, PLATFORMS, categoryOf, visaTypeLabel } from '../config/constants';
import { useAlert } from '../context/AlertContext';
import { useAuth } from '../context/AuthContext';
import { useCallTexts } from '../hooks/useCallTexts';
import { useLeadRecords, type LeadEmail } from '../hooks/useLeadRecords';
import CallRecordingPlayer from '../components/calls/CallRecordingPlayer';
import LeadCallLogsTab from '../components/calls/LeadCallLogsTab';
import DateField from '../components/DateField';
import LeadReminderModal from '../components/LeadReminderModal';
import TimePicker12Hour from '../components/TimePicker12Hour';
import DistrictField from '../components/leads/DistrictField';
import LeadEmailForm from '../components/leads/LeadEmailForm';
import LeadNotes, { CallNote } from '../components/leads/LeadNotes';
import LeadQualityPicker from '../components/leads/LeadQualityPicker';
import { LeadDocumentList, LeadEmailList } from '../components/leads/LeadRecordLists';
import MeetModal from '../components/leads/MeetModal';
import PersonPicker from '../components/leads/PersonPicker';
import StageBar from '../components/leads/StageBar';
import UserAvatar from '../components/UserAvatar';
import { formatIndianDate, formatIndianDateTime, formatIndianTime, timeAgo, toISTDateKey } from '../utils/dateTimeUtils';
import { formatAcademicScore } from '../utils/formatUtils';
import { allFollowUps, followUpTime, followUpWhen } from '../utils/followUps';
import { decryptLeadId, encryptLeadId } from '../utils/leadIdCrypto';
import { leadNo } from '../utils/leadNumber';
import { activityWhen, historyText, isOverdue, reminderLines, stageLabel, type HistoryKind, type HistoryLine, type LeadOverview, type LeadReminder } from '../utils/leadOverview';
import { LEAD_QUALITIES, qualityOf, type LeadQuality } from '../utils/leadQuality';
import { LEAD_SOURCES, leadSourceOf } from '../utils/leadSource';
import { getAttributionRows, getOriginLabel, humanizeAnswer, parseFormResponses } from '../utils/metaLead';
import { firstLetter } from '../utils/plainName';
import { parseRemarks } from '../utils/remarks';
import { nameWithSalutation, SALUTATIONS } from '../utils/salutation';
import { findStaff, toLeadPeople, toStaffPerson, type StaffPerson } from '../utils/staffList';
import type { Lead } from '../types';

const TABS = ['General', 'Calls', 'Documents', 'Emails', 'History'] as const;
type Tab = (typeof TABS)[number];
const LATEST = 15; // history lines on the General tab; the History tab has all

// The boxes, rows and buttons come from the staff's lead page (styles/crm-design-system.css), so both pages look alike
const LINE = 'absolute bg-slate-300';
const MUTED = 'text-[var(--muted)]';
const CLOCK = '!h-[34px] !rounded-[6px] !border-slate-300 !bg-white';
const ICON_BTN = 'btn inline-flex items-center gap-1.5';
const TASK_BOX = 'card space-y-2 px-3.5 py-3 text-[13px]';
const AMBER = 'rounded-[6px] border border-amber-200 bg-amber-50';
const ICONS: Record<HistoryKind, LucideIcon> = {
  stage: Flag,
  person: UserRound,
  created: Info,
  comment: MessageSquareText,
  call: Phone,
  message: Send,
  reminder: Bell,
  other: Pencil,
};

/** A field: its name, what is in it, and how it is changed. Without the last it is only to look at. */
type Row = [label: string, value: ReactNode, input?: ReactNode];

/** A box on the left: its name, then its fields or what else is in it. */
function Section({ title, tag, rows = [], editing, onEdit, className = '', children }: { title: string; tag?: string; rows?: Row[]; editing?: boolean; onEdit?: () => void; className?: string; children?: ReactNode }) {
  return (
    <section id={title} className={`card sec scroll-mt-16 ${className}`}>
      <h3>
        <span>{title}</span>
        {tag && <span className="tag">{tag}</span>}
        {onEdit && !editing && (
          <button type="button" onClick={onEdit} aria-label={`Edit ${title}`}>
            Edit
          </button>
        )}
      </h3>
      {rows.length > 0 && (
        <div className="fields">
          {rows.map(([label, value, input], i) => (
            <div key={i} className="f">
              <label>{label}</label>
              {editing && input ? <div className="min-w-0">{input}</div> : <span className="whitespace-pre-line">{value || <span className="em">Not specified</span>}</span>}
            </div>
          ))}
        </div>
      )}
      {children}
    </section>
  );
}

/** A coloured name on the activity line: what is planned, and each day. */
function Mark({ color, first, children }: { color: string; first?: boolean; children: ReactNode }) {
  return (
    <li className="relative pb-3.5 pl-11 text-center">
      <span className={`${LINE} bottom-0 left-4 w-px ${first ? 'top-3' : 'top-0'}`} />
      <span className={`${LINE} left-4 right-0 top-3 h-px`} />
      <h2 className={`relative inline-block rounded-full px-3.5 text-[12px] font-semibold leading-[22px] text-white ${color}`}>{children}</h2>
    </li>
  );
}

/** A round icon on the activity line with its card. */
function Entry({ icon: Icon, tone, card = 'card', last, children }: { icon: LucideIcon; tone: string; card?: string; last?: boolean; children: ReactNode }) {
  return (
    <li className="relative flex gap-3 pb-3.5">
      <span className={`${LINE} left-4 top-0 w-px ${last ? 'h-4' : 'bottom-0'}`} />
      <span className={`${LINE} left-8 top-4 h-px w-3`} />
      <span className={`relative grid h-8 w-8 shrink-0 place-items-center rounded-full ${tone}`}>
        <Icon size={16} />
      </span>
      <div className={`${card} min-w-0 flex-1 px-4 py-3 text-[13px]`}>{children}</div>
    </li>
  );
}

const QUIET = 'border border-slate-300 bg-white text-slate-500';
const BLUE = 'bg-[var(--primary)] text-white';

/** The first line of a card: what it is, when, and who. */
function Head({ title, time, strong, who }: { title: string; time?: string; strong?: boolean; who: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
      <p className={`min-w-0 whitespace-pre-line break-words font-bold ${strong ? '' : MUTED}`}>{title}</p>
      {time && <p className={`text-[12px] ${MUTED}`}>{time}</p>}
      <div className={`ml-auto text-[12px] ${MUTED}`}>{who}</div>
    </div>
  );
}

const today = () => toISTDateKey(new Date());
const tomorrow = () => toISTDateKey(Date.now() + 86400000);
const dayTitle = (key: string): string => {
  const yesterday = toISTDateKey(Date.now() - 86400000);
  return key === today() ? 'Today' : key === yesterday ? 'Yesterday' : formatIndianDate(`${key}T12:00:00+05:30`);
};

/** A line in the white box of a task: its owner, who does it, the deadline. */
function TaskLine({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
      <span className={`w-[84px] shrink-0 ${MUTED}`}>{label}:</span>
      <div className="flex min-w-0 flex-1 basis-[120px] font-semibold">{children}</div>
    </div>
  );
}

/** The day of a reminder as a leaf of a calendar. */
function CalendarLeaf({ date, time }: { date: string; time: string }) {
  const part = (options: Intl.DateTimeFormatOptions) => new Date(`${date}T12:00:00+05:30`).toLocaleDateString('en-IN', { ...options, timeZone: 'Asia/Kolkata' });
  return (
    <div aria-hidden="true" className="hidden h-[88px] w-[88px] shrink-0 place-items-center rounded-[6px] bg-amber-100 min-[420px]:grid">
      <div className="w-[74px] overflow-hidden rounded-md border border-[var(--primary)] bg-white pb-1 text-center uppercase leading-tight">
        <div className="mb-0.5 h-2.5 bg-[var(--primary)]" />
        <p className="text-[18px] font-semibold text-slate-800">{part({ day: 'numeric' })}</p>
        <p className="text-[9px] text-slate-500">{part({ month: 'long' })}</p>
        <p className="whitespace-nowrap text-[9px] text-[var(--primary)]">
          {part({ weekday: 'short' })} {time}
        </p>
      </div>
    </div>
  );
}

/** One lead for the marketing team: everything known about it, and Edit buttons for what people write on it. Staff and admins have CandidateDetail. */
export default function MarketingLeadDetail() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const token = encryptLeadId(decryptLeadId(id)) || id;
  const [loaded, setLoaded] = useState<{ token: string; data: LeadOverview } | null>(null);
  const [error, setError] = useState('');
  const [people, setPeople] = useState<StaffPerson[]>([]);
  const [tab, setTab] = useState<Tab>('General');
  const [find, setFind] = useState('');
  const { user } = useAuth();
  const { showAlert } = useAlert();

  // The boxes that are open for changes, and what was typed in them. The rest of the page keeps refreshing meanwhile
  const [editing, setEditing] = useState<string[]>([]);
  const [edits, setEdits] = useState<LeadValues>({});
  const [saving, setSaving] = useState(false);
  const [moved, setMoved] = useState<{ id: string; date: string; time: string; text: string; login: string } | null>(null); // the reminder that is being changed; a new task has no id yet
  const [calls, setCalls] = useState<CallLogDTO[]>([]);
  const callText = useCallTexts(token);

  // What the buttons at the top open: the two popups, and the email form with the Gmail address it is sent from
  const [popup, setPopup] = useState<'reminder' | 'meet' | null>(null);
  const [gmail, setGmail] = useState('');
  const [openingEmail, setOpeningEmail] = useState(false);
  const emails = useLeadRecords('emails', token);

  const data = loaded?.token === token ? loaded.data : null;
  // The list already knows most of it, so the page is there at once
  const lead: Lead | null = data?.lead || seenLead(token) || seenLead(decryptLeadId(token));

  const load = useCallback(
    (quiet = false) => {
      let current = true;
      if (!quiet) setError('');
      crmService
        .getLeadOverview(token)
        .then((d) => {
          if (!current) return;
          setLoaded({ token, data: d });
          setError('');
        })
        .catch((e: any) => {
          const gone = e?.status === 404 || e?.response?.status === 404;
          if (current && (gone || !quiet)) setError(gone ? 'This lead was not found.' : 'Could not load this lead. Please try again.');
        });
      return () => {
        current = false;
      };
    },
    [token]
  );

  // What others change on the lead appears by itself, as on the Leads page
  useEffect(() => {
    let stop = load();
    const again = (quiet: boolean) => {
      stop();
      stop = load(quiet);
    };
    const pulled = () => again(false);
    window.addEventListener('app:pull-to-refresh', pulled);
    const timer = setInterval(() => again(true), 60000);
    return () => {
      stop();
      window.removeEventListener('app:pull-to-refresh', pulled);
      clearInterval(timer);
    };
  }, [load]);

  // Another lead on the same page starts afresh
  useEffect(() => {
    setEditing([]);
    setEdits({});
    setMoved(null);
    setFind('');
    setCalls([]);
    setPopup(null);
    setGmail('');
    let current = true;
    const get = () => {
      callLogsService.getLeadCallLogs(token).then((list) => current && setCalls(list)).catch(() => {});
    };
    get();
    window.addEventListener('ssa-call-logs-updated', get);
    window.addEventListener('app:pull-to-refresh', get);
    return () => {
      current = false;
      window.removeEventListener('ssa-call-logs-updated', get);
      window.removeEventListener('app:pull-to-refresh', get);
    };
  }, [token]);

  useEffect(() => {
    crmService.getLeadPeople().then((p) => setPeople(toLeadPeople(p))).catch(() => {});
  }, []);

  const nameOf = useCallback((login: string) => findStaff(people, login)?.name || login, [people]);

  // Every history ends with the lead coming in; older leads have no line of their own for it
  const history = useMemo<HistoryLine[]>(() => {
    const lines = data?.history || [];
    const created = data?.lead.createdTime || data?.lead.createdAt;
    if (!created || lines.some((h) => h.type === 'LEAD_CAPTURED')) return lines;
    return [...lines, { at: created, person: '', type: 'LEAD_CAPTURED', title: '', text: null, field: null, from: null, to: null }];
  }, [data]);

  const back = () => (window.history.state?.idx > 0 ? navigate(-1) : navigate('/admin-leads', { replace: true }));

  const backButton = (
    <button type="button" onClick={back} className="crumb">
      ‹ Back to Leads
    </button>
  );
  const problem = error && (
    <div role="alert" className="flex flex-wrap items-center justify-between gap-3 mb-4 rounded-[6px] border border-red-200 bg-red-50 px-4 py-3 text-[13px] text-red-700">
      {error}
      <button type="button" onClick={() => load()} className="font-semibold underline cursor-pointer">
        Try again
      </button>
    </div>
  );

  if (!lead) {
    return (
      <div className="crm-w px-3.5 py-3 sm:px-[18px]">
        {backButton}
        {problem || <p className={`py-12 text-center text-[13px] ${MUTED}`}>Loading…</p>}
      </div>
    );
  }

  const number = leadNo(lead);
  const digits = String(lead.phoneNumber || '').replace(/\D/g, '');
  const phone = digits.length === 10 ? `91${digits}` : digits;
  const answer = (v: unknown) => (v == null ? '' : humanizeAnswer(String(v)));
  const budget = answer(lead.budgetRange || lead.clientBudget);
  const closing = lead.closingDate || lead.purchaseTimeline;
  const createdText = `${number ? `Lead #${number}\n` : ''}Source: ${leadSourceOf(lead)}`;
  const answers = parseFormResponses(lead.metaFormResponses);
  const open = (data?.reminders || []).filter((r) => !r.done);
  const done = (data?.reminders || []).filter((r) => r.done);

  /** The server sends names, so the photo is looked up by name too. */
  const photo = (name: string, size?: number) => <UserAvatar person={findStaff(people, name) || people.find((p) => p.name === name)} name={nameOf(name)} size={size} />;
  /** A name with its photo. */
  const who = (name?: string | null, order = '') =>
    name && (
      <span className={`inline-flex items-center gap-1.5 ${order}`}>
        {nameOf(name)}
        {photo(name)}
      </span>
    );

  const closingDay = closing && /^\d{4}-\d{2}-\d{2}/.test(closing) ? closing.slice(0, 10) : '';
  const followUps = allFollowUps(data?.followUps || []);

  /** What is on the lead now, as the boxes show it. */
  const now: LeadValues = {
    status: (lead.status || 'CREATED').toUpperCase(),
    budgetRange: budget,
    salutation: lead.salutation || '',
    customerName: lead.customerName || '',
    phoneNumber: lead.phoneNumber || '',
    email: lead.email || '',
    address: lead.address || '',
    city: lead.city || lead.location || '',
    district: lead.district || '',
    source: leadSourceOf(lead),
    quality: qualityOf(lead) || '',
    visaType: categoryOf(lead.visaType)?.type || '',
    educationalQualification: answer(lead.educationalQualification),
    studentPercentage: lead.studentPercentage || lead.cgpa || '',
    age: answer(lead.age),
    areYouInterested: answer(lead.areYouInterested),
    areYouWorking: answer(lead.areYouWorking),
    paymentStatus: String(lead.paymentStatus || '').toUpperCase(),
    paymentDetails: lead.paymentDetails || '',
    closingDate: closingDay,
    ...Object.fromEntries(followUps.flatMap((f) => [[`date${f.step}`, f.date || ''], [`time${f.step}`, followUpTime(f)], [`feedback${f.step}`, f.feedback || '']])),
  };
  const typed = (field: string) => edits[field] ?? now[field] ?? '';
  const type = (field: string, value: string) => setEdits((all) => ({ ...all, [field]: value }));

  const line = (field: string, label: string, kind = 'text') => (
    <input type={kind} aria-label={label} maxLength={255} value={typed(field)} onChange={(e) => type(field, e.target.value)} className="w-full" />
  );
  const lines = (field: string, label: string, most = 2000) => (
    <textarea rows={2} aria-label={label} maxLength={most} value={typed(field)} onChange={(e) => type(field, e.target.value)} className="w-full" />
  );
  /** A list to choose from. "Not set" is there only where nothing is set, or where it can be taken off again. */
  const choice = (field: string, label: string, options: (readonly [value: string, name: string])[], canTakeOff = false) => (
    <select aria-label={label} value={typed(field)} onChange={(e) => type(field, e.target.value)} className="w-full">
      {(canTakeOff || !now[field]) && <option value="">Not set</option>}
      {now[field] && !options.some(([value]) => value === now[field]) && <option value={now[field]}>{now[field]}</option>}
      {options.map(([value, name]) => (
        <option key={value} value={value}>
          {name}
        </option>
      ))}
    </select>
  );
  const contact = (input: ReactNode) => (lead.customerId ? input : undefined);

  // Who wrote a note is told only of people the marketing team knows, as in the history
  const notes = parseRemarks(lead.notes, lead.createdTime || lead.createdAt || '', '')
    .reverse()
    .map((n) => ({ ...n, author: [...people, ...(user ? [toStaffPerson(user)] : [])].find((p) => [p.login, p.name].some((x) => x.toLowerCase() === n.author.toLowerCase()))?.name || '' }));
  const payment = PAYMENT[now.paymentStatus] || answer(lead.paymentStatus) || PAYMENT.UNPAID;
  const paid = <span style={{ color: `var(--${now.paymentStatus === 'PAID' ? 'done' : now.paymentStatus === 'PARTIAL' ? 'warn' : 'danger'})` }}>{payment}</span>;
  const closingText = closingDay ? formatIndianDate(`${closingDay}T12:00:00+05:30`) : closing;

  // The same fields under the same names as on the page of the staff
  const sections: [title: string, rows: Row[], tag?: string][] = [
    [
      'Lead Information',
      [
        ['Stage', stageLabel(lead.status), choice('status', 'Stage', CANONICAL_LEAD_STATUSES.map((s) => [s.value, s.label]))],
        ['Lead Quality', qualityOf(lead), choice('quality', 'Lead Quality', LEAD_QUALITIES.map((q) => [q, q]), true)],
        ['Salutation', lead.salutation ? `${lead.salutation}.` : 'Not set', choice('salutation', 'Salutation', SALUTATIONS.map((s) => [s, `${s}.`]), true)],
        ['Lead Name', lead.customerName || '—', contact(line('customerName', 'Lead Name'))],
        ['Phone', phone ? <a href={`tel:+${phone}`}>{lead.phoneNumber}</a> : lead.phoneNumber || '—', contact(line('phoneNumber', 'Phone', 'tel'))],
        ['Email', lead.email && <a href={`mailto:${lead.email}`}>{lead.email}</a>, contact(line('email', 'Email', 'email'))],
        ['Address', lead.address || '—', lines('address', 'Address', 500)],
        ['City / Location', lead.city || lead.location || '—', contact(line('city', 'City / Location'))],
        ['District', lead.district || '—', <DistrictField key="district" value={typed('district')} onChange={(district) => type('district', district)} className="w-full" />],
        ['Responsible Person', who(lead.assignedTo, 'flex-row-reverse') || 'Not assigned'],
        ['Visa Type', visaTypeLabel(lead.visaType), choice('visaType', 'Visa Type', LEAD_CATEGORIES.map((c) => [c.type, c.label]))],
        ['Client Budget', budget],
        ['Payment Status', paid],
        ['Source', leadSourceOf(lead), choice('source', 'Source', LEAD_SOURCES.map((s) => [s, s]))],
        ['Platform', PLATFORMS[String(lead.platform || '').toUpperCase()]?.label || lead.platform],
        ['Campaign', lead.campaignName || '—'],
        ['Closing Date', closingText || 'Not Set', <DateField key="closing" aria-label="Closing Date" value={typed('closingDate')} onChange={(day) => type('closingDate', day)} className="w-full" />],
      ],
    ],
    ['Notes', []],
    ['Follow-up', []],
    [
      'Payment Settlement',
      [
        ['Payment Status', paid, choice('paymentStatus', 'Payment Status', Object.entries(PAYMENT))],
        ['Client Budget', budget, line('budgetRange', 'Client Budget')],
        ['Payment Remarks', lead.paymentDetails, line('paymentDetails', 'Payment Remarks')],
      ],
    ],
    [
      'Eligibility & Survey Responses',
      [
        ['Qualification', answer(lead.educationalQualification), line('educationalQualification', 'Qualification')],
        ['Age Bracket', answer(lead.age), line('age', 'Age Bracket')],
        ['Working Status', answer(lead.areYouWorking), line('areYouWorking', 'Working Status')],
        ['Score / CGPA', formatAcademicScore(lead.studentPercentage || lead.cgpa), line('studentPercentage', 'Score / CGPA')],
        ['Confirmation', answer(lead.leadConfirm)],
        ['Interested', answer(lead.areYouInterested), line('areYouInterested', 'Interested')],
      ],
    ],
    ...(answers.length ? [['Lead Form Responses', answers.map((a) => [a.label, humanizeAnswer(a.value)]), `${answers.length} answer${answers.length === 1 ? '' : 's'}`] as [string, Row[], string]] : []),
    [
      'Ad Attribution',
      [
        ...getAttributionRows(lead).map((r): Row => [
          r.label,
          <>
            {r.value}
            {r.metaId && !r.idIsValue && <small className={`block font-mono text-[11px] font-normal ${MUTED}`}>ID {r.metaId}</small>}
          </>,
        ]),
        ['Submitted', formatIndianDateTime(lead.createdTime || lead.createdAt, { fallback: '' })],
      ],
      getOriginLabel(lead.isOrganic).text,
    ],
  ];

  const followUpBox = (changing: boolean) =>
    !data ? (
      <p className="fu-info">{error ? 'Not loaded' : 'Loading…'}</p>
    ) : (
      <>
        {changing && <p className="fu-info">A follow-up with a date and feedback sets a reminder by itself.</p>}
        {followUps.map((f) =>
          changing ? (
            <div key={f.step} className="fu-row">
              <div className="fu-when">
                <label>
                  Follow-up {f.step}
                  <DateField aria-label={`Follow-up ${f.step} date`} value={typed(`date${f.step}`)} onChange={(day) => type(`date${f.step}`, day)} />
                </label>
                <div className="fu-time">
                  <small>Time</small>
                  <TimePicker12Hour value={typed(`time${f.step}`)} disabled={!typed(`date${f.step}`)} onChange={(time) => type(`time${f.step}`, time)} />
                </div>
              </div>
              <label>
                Follow-up {f.step} feedback
                {lines(`feedback${f.step}`, `Follow-up ${f.step} feedback`)}
              </label>
            </div>
          ) : (
            <div key={f.step} className="fu-row">
              <div>
                <small>Follow-up {f.step}</small>
                <span className={f.date ? '' : 'none'}>{followUpWhen(f) || '—'}</span>
                {f.reminder && <small className="fu-set">Reminder set</small>}
              </div>
              <div>
                <small>Follow-up {f.step} feedback</small>
                <span className={f.feedback ? '' : 'none'}>{f.feedback || '—'}</span>
              </div>
            </div>
          )
        )}
      </>
    );

  const edit = (title: string) => setEditing((open) => (open.includes(title) ? open : [...open, title]));
  const refresh = () =>
    crmService
      .getLeadOverview(token)
      .then((d) => setLoaded({ token, data: d }))
      .catch(() => {})
      .then(() => window.dispatchEvent(new CustomEvent('crm-data-updated')));

  const log = (title: string, description: string) =>
    leadActivityService.logActivity(token, { userName: user?.login || user?.firstName || 'Counselor', userRole: user?.authorities?.[0], actionType: 'OUTREACH', title, description });
  const writeEmail = async () => {
    setOpeningEmail(true);
    try {
      const google = await integrationsService.getGoogleStatus();
      if (!google.connected) return await integrationsService.connectGoogle();
      setGmail(google.googleEmail || google.email || 'Connected Gmail');
      setTab('Emails');
    } catch (err: any) {
      showAlert({ title: 'Gmail', message: err?.message || 'Unable to connect Gmail right now.' });
    } finally {
      setOpeningEmail(false);
    }
  };
  /** The email is already sent, so a problem here must not look like a failed email. */
  const rememberEmail = (email: LeadEmail) => emails.add(email).catch(() => emails.keepHere(email));

  const save = async () => {
    if ([edits.customerName, edits.phoneNumber].some((value) => value !== undefined && !value.trim())) {
      showAlert({ title: 'Not saved', message: 'The name and the phone number cannot be empty.' });
      return;
    }
    setSaving(true);
    try {
      const { saved, failed, why } = await saveLeadEdits(token, now, edits, user);
      await refresh();
      setEdits((all) => Object.fromEntries(Object.entries(all).filter(([field]) => !saved.includes(field))));
      if (failed.length) showAlert({ title: 'Some changes not saved', message: `Not saved: ${failed.join(', ')}.\n${why || 'Please try again.'}`, icon: 'error' });
      else setEditing([]);
    } catch (err: any) {
      showAlert({ title: 'Not saved', message: err?.message || 'Please try again.', icon: 'error' });
    } finally {
      setSaving(false);
    }
  };

  /** Hot, Warm, Cold or no mark: saved with the press, and written into the history as on the staff's page. */
  const saveQuality = async (next: LeadQuality | null) => {
    const old = qualityOf(lead) || 'Not set';
    setSaving(true);
    try {
      await crmService.updateLeadQuality(token, next);
      setLoaded((all) => (all?.token === token && all.data ? { ...all, data: { ...all.data, lead: { ...all.data.lead, leadQuality: next } } } : all));
      await leadActivityService.logActivity(token, {
        userName: user?.login || user?.firstName || 'Counselor',
        userRole: user?.authorities?.[0],
        actionType: 'DATA_MODIFY',
        title: 'Lead quality changed',
        description: `${old} to ${next || 'Not set'}`,
        fieldChanged: 'leadQuality',
        oldValue: old,
        newValue: next || 'Not set',
      });
      await refresh();
    } catch (err: any) {
      showAlert({ title: 'Lead quality not changed', message: err?.message || 'Could not save. Please try again.', icon: 'error' });
    } finally {
      setSaving(false);
    }
  };

  /** Changes a reminder, and shows the page and the calendar as they are after it. */
  const changeReminder = async (change: Promise<unknown>) => {
    setSaving(true);
    try {
      await change;
      await refresh();
      setMoved(null);
      void reminderNotificationService.fetchEvents(undefined, true);
    } catch (err: any) {
      showAlert({ title: 'Not saved', message: err?.message || 'Please try again.', icon: 'error' });
    } finally {
      setSaving(false);
    }
  };
  /** The reminder of a follow-up is changed with the follow-up, so that both stay the same. */
  const editReminder = (r: LeadReminder) => {
    if (/^Follow-up \d+ with /.test(r.title)) {
      edit('Follow-up');
      setTimeout(() => document.getElementById('Follow-up')?.scrollIntoView({ behavior: 'smooth' }));
    } else setMoved({ id: r.id!, date: r.date, time: (r.time || '09:00').slice(0, 5), text: r.text || '', login: r.login || '' });
  };

  // Only staff and support staff get tasks
  const assignees: StaffPerson[] = (data?.assignees || []).filter((a) => !a.admin).map((a) => ({ login: a.login, name: a.name, imageUrl: a.imageUrl || findStaff(people, a.login)?.imageUrl, admin: false }));
  /** Starts with tomorrow, 9:00 am. */
  const newTask = () => setMoved({ id: '', date: tomorrow(), time: '09:00', text: '', login: findStaff(assignees, lead.assignedTo)?.login || '' });
  /** Saves the open form. The server tells the person who has to do it, and reminds them an hour before the deadline. */
  const saveTask = () => {
    if (!moved) return;
    const before = open.find((r) => r.id && r.id === moved.id);
    const text = moved.text.trim();
    const sameTime = before?.date === moved.date && (before.time || '09:00').slice(0, 5) === moved.time;
    if (!sameTime && isOverdue({ date: moved.date, time: moved.time, title: text, person: '' })) {
      showAlert({ title: 'Not saved', message: 'This deadline is already over. Please choose a later one.' });
      return;
    }
    const values = { eventDate: moved.date, eventTime: moved.time, description: text };
    void changeReminder(
      before
        ? notificationApiService.updateEvent(moved.id, { ...values, ...(moved.login !== (before.login || '') && { userId: moved.login }) })
        : notificationApiService.createEvent({
            ...values,
            userId: moved.login,
            title: `Task: ${lead.customerName || 'Lead'}`,
            eventType: 'TASK',
            priority: 'MEDIUM',
            candidateId: decryptLeadId(token) || undefined,
            candidateName: lead.customerName,
            isCompleted: false,
          })
    );
  };

  /** What there is to do, by whom and until when. */
  const taskForm = (r?: LeadReminder) =>
    moved && (
      <fieldset disabled={saving} className="mt-3 min-w-0 space-y-3">
        <label className={`block ${MUTED}`}>
          What to do
          <textarea rows={2} aria-label="What to do" maxLength={2000} value={moved.text} onChange={(e) => setMoved({ ...moved, text: e.target.value })} className="mt-1 w-full" />
        </label>
        <div className={TASK_BOX}>
          {r?.owner && <TaskLine label="Task owner">{who(r.owner, 'flex-row-reverse')}</TaskLine>}
          {assignees.length > 0 && (
            <TaskLine label="Assignee">
              <PersonPicker
                label="Assignee"
                // Who has the task now stays in the list
                staff={moved.login && !findStaff(assignees, moved.login) ? [findStaff(people, moved.login) || { login: moved.login, name: r?.person || moved.login, admin: false }, ...assignees] : assignees}
                value={moved.login || undefined}
                placeholder={moved.login ? undefined : 'Choose'}
                noneLabel={null}
                disabled={saving}
                onPick={(login) => setMoved({ ...moved, login })}
                className="inline-flex h-[34px] w-full min-w-0 items-center gap-2 rounded-[6px] border border-slate-300 bg-white px-2.5 text-[13px] font-semibold text-slate-900 focus:border-blue-500 focus:outline-none cursor-pointer"
              />
            </TaskLine>
          )}
          <TaskLine label="Deadline">
            <div className="grid w-full gap-2 min-[480px]:grid-cols-2">
              <DateField required aria-label="Date" min={today()} value={moved.date} onChange={(date) => setMoved({ ...moved, date })} className="w-full" />
              <TimePicker12Hour value={moved.time} onChange={(time) => setMoved({ ...moved, time })} className={CLOCK} />
            </div>
          </TaskLine>
        </div>
        <div className="flex gap-2">
          <button type="button" disabled={!moved.date || (!r && !(moved.text.trim() && moved.login))} onClick={saveTask} className="btn p">
            {saving ? 'Saving…' : 'Save'}
          </button>
          <button type="button" onClick={() => setMoved(null)} className="btn">
            Cancel
          </button>
        </div>
      </fieldset>
    );

  const needle = find.trim().toLowerCase();
  const found = needle
    ? history.filter((h) => {
        const { kind, title, text } = historyText(h, nameOf);
        return [title, kind === 'created' ? createdText : text, h.person && nameOf(h.person), formatIndianDateTime(h.at)].join(' ').toLowerCase().includes(needle);
      })
    : history;

  /** The history as the activity line, day by day. */
  const activity = (lines: HistoryLine[]) => {
    const days = new Map<string, HistoryLine[]>();
    lines.forEach((h) => days.set(toISTDateKey(h.at), [...(days.get(toISTDateKey(h.at)) || []), h]));
    const end = lines[lines.length - 1];
    return [...days].map(([day, list]) => [
      <Mark key={day} color="bg-[var(--primary)]">
        {dayTitle(day)}
      </Mark>,
      ...list.map((h, i) => {
        const { kind, title, text, change } = historyText(h, nameOf);
        const strong = kind === 'call' || kind === 'comment';
        // The line of a call has the time at which the call ended
        const call = kind === 'call' ? calls.find((c) => c.endedAt && new Date(c.endedAt).getTime() === new Date(h.at).getTime()) : undefined;
        const said = call && callText.texts.find((t) => String(t.callId) === String(call.id));
        return (
          <Entry key={`${day}-${i}`} icon={ICONS[kind]} tone={strong ? BLUE : QUIET} last={h === end}>
            <Head title={title} time={formatIndianTime(h.at)} strong={strong} who={who(h.person)} />
            <div className="whitespace-pre-line break-words [&>*]:mt-1.5">
              {kind === 'call' && (
                <p>
                  Customer <span className="font-semibold">{lead.customerName}</span> {lead.phoneNumber}
                </p>
              )}
              {change ? (
                <p className="flex flex-wrap items-center gap-2">
                  <span className="tag">{change[0]}</span>→<span className="tag">{change[1]}</span>
                </p>
              ) : (
                <p className="empty:hidden">{kind === 'created' ? createdText : text}</p>
              )}
              {call?.recordingUrl && <CallRecordingPlayer callLogId={call.id} recordingUrl={call.recordingUrl} leadId={token} />}
              {said && (
                <ul>
                  <CallNote call={said} />
                </ul>
              )}
            </div>
          </Entry>
        );
      }),
    ]);
  };
  const waiting = <p className={`pb-3.5 pl-11 text-[13px] ${MUTED}`}>{error ? 'Not loaded' : 'Loading…'}</p>;

  return (
    <div className="crm-w mx-auto max-w-[1720px] px-3.5 pb-8 pt-3 sm:px-[18px]">
      {backButton}
      {problem}

      <header className="card sec">
        <div className="head">
          <div className="av">{firstLetter(lead.customerName)}</div>
          <div className="hi">
            <h1>
              <span>
                {number && `#${number} · `}
                {nameWithSalutation(lead, lead.customerName || 'Candidate')}
              </span>
              <span className="tag">{visaTypeLabel(lead.visaType)}</span>
            </h1>
            <div className="sub">
              {lead.city || lead.location || 'Location'} · Inquired on {formatIndianDateTime(lead.createdTime || lead.createdAt, { fallback: 'Recent' })}
            </div>
          </div>
          <div className="acts">
            {phone && (
              <a href={`https://wa.me/${phone}`} target="_blank" rel="noreferrer" className="btn g">
                WhatsApp
              </a>
            )}
            {phone && (
              <a href={`tel:+${phone}`} className="btn">
                Call
              </a>
            )}
            <button type="button" disabled={openingEmail} onClick={writeEmail} className={ICON_BTN}>
              <img src="/icons/gmail-classic.png" alt="" className="h-3.5 w-3.5 shrink-0 object-contain" />
              {openingEmail ? 'Connecting…' : 'Send Email'}
            </button>
            <button type="button" onClick={() => setPopup('reminder')} className={ICON_BTN}>
              <img src="/icons/google-calendar.png" alt="" className="h-3.5 w-3.5 shrink-0 object-contain" />
              Reminder
            </button>
            <button type="button" onClick={() => setPopup('meet')} className={ICON_BTN}>
              <img src="/icons/google-meet.png" alt="" className="h-3.5 w-3.5 shrink-0 object-contain" />
              Google Meet
            </button>
          </div>
        </div>
        <div className="dates">
          <span>
            Start: <b>{formatIndianDate(lead.createdTime || lead.createdAt, { fallback: '—' })}</b>
          </span>
          <span>
            Closing: <b>{closingText || 'Not Set'}</b>
          </span>
        </div>
        <div className="px-[20px] pb-3">
          <LeadQualityPicker value={qualityOf(lead)} onChange={saveQuality} disabled={saving} />
        </div>
        <div className="px-[20px] pb-4">
          <StageBar status={lead.status} />
        </div>
        <div role="tablist" className="tabs">
          {TABS.map((t) => (
            <button key={t} type="button" role="tab" aria-selected={tab === t} onClick={() => setTab(t)} className="tab">
              {t}
            </button>
          ))}
        </div>
      </header>

      {tab === 'General' && (
        // On a phone: what comes next, then the fields, then the history
        <div className="grid gap-y-4 lg:grid-cols-2 lg:grid-rows-[auto_1fr] lg:gap-x-4 lg:gap-y-0">
          <ol className="min-w-0 lg:col-start-2">
            <Mark first color="bg-emerald-700">
              Things to do
            </Mark>
            {!data && <li>{waiting}</li>}
            {data && (open.length === 0 || assignees.length > 0) && (
              <Entry icon={assignees.length > 0 ? Plus : Check} tone={QUIET}>
                {open.length === 0 && moved?.id !== '' && <p className={MUTED}>Nothing planned</p>}
                {moved?.id === '' ? (
                  <>
                    <p className="font-bold">New task</p>
                    {taskForm()}
                  </>
                ) : (
                  assignees.length > 0 && (
                    <button type="button" disabled={saving} onClick={newTask} className={`btn ${open.length === 0 ? 'mt-2' : ''}`}>
                      New task
                    </button>
                  )
                )}
              </Entry>
            )}
            {open.map((r, i) => {
              const [title, text] = reminderLines(r);
              const changing = !!r.id && moved?.id === r.id;
              const set = r.created && `${dayTitle(toISTDateKey(r.created))}, ${formatIndianTime(r.created)}`;
              return (
                <Entry key={r.id || i} icon={Check} tone="bg-amber-500 text-white" card={AMBER}>
                  <div className="flex gap-2.5">
                    {r.id && (
                      <input
                        type="checkbox"
                        aria-label="Completed"
                        title="Completed"
                        checked={false}
                        disabled={saving}
                        onChange={() => changeReminder(notificationApiService.completeEvent(r.id!))}
                        className="mt-[3px] h-4 w-4 shrink-0 cursor-pointer"
                      />
                    )}
                    <div className="min-w-0 flex-1">
                      <Head strong title={title} time={set || undefined} who={r.owner ? photo(r.person, 26) : who(r.person)} />
                    </div>
                  </div>
                  {changing ? (
                    taskForm(r)
                  ) : (
                    <>
                      <div className="mt-2.5 flex gap-3.5">
                        <CalendarLeaf date={r.date} time={activityWhen(r).split(', ')[1]} />
                        <div className="min-w-0 flex-1 space-y-2.5">
                          <div className="flex items-center gap-2 text-slate-500">
                            <button
                              type="button"
                              disabled={!r.id || saving}
                              onClick={() => editReminder(r)}
                              className="inline-flex min-w-0 flex-wrap items-center gap-x-1.5 rounded-[4px] bg-amber-100 px-2.5 py-1.5 text-left text-[13px] text-slate-600 enabled:cursor-pointer"
                            >
                              Deadline
                              <span className={`font-medium ${isOverdue(r) ? 'text-red-700' : 'text-slate-900'}`}>
                                {activityWhen(r)}
                                {isOverdue(r) && ' (overdue)'}
                              </span>
                              {r.id && <ChevronDown size={14} />}
                            </button>
                            <Bell size={15} className="shrink-0" />
                          </div>
                          {text && <p className="whitespace-pre-line break-words">{text}</p>}
                          {r.owner && (
                            <div className={`${TASK_BOX} relative pr-12`}>
                              <TaskLine label="Task owner">{who(r.owner, 'flex-row-reverse')}</TaskLine>
                              <TaskLine label="Assignee">{who(r.person, 'flex-row-reverse')}</TaskLine>
                              <button
                                type="button"
                                aria-label="Change the task"
                                title="Change"
                                disabled={saving}
                                onClick={() => editReminder(r)}
                                className="absolute bottom-2.5 right-2.5 grid h-8 w-8 place-items-center rounded-full bg-blue-50 text-[var(--primary)] cursor-pointer"
                              >
                                <SlidersHorizontal size={15} />
                              </button>
                            </div>
                          )}
                        </div>
                      </div>
                      {r.id && (
                        <div className="mt-3 flex gap-2">
                          <button type="button" disabled={saving} onClick={() => changeReminder(notificationApiService.completeEvent(r.id!))} className="btn p">
                            Completed
                          </button>
                          <button type="button" disabled={saving} onClick={() => editReminder(r)} className="btn">
                            Edit
                          </button>
                        </div>
                      )}
                    </>
                  )}
                </Entry>
              );
            })}
            {done.length > 0 && (
              <Entry icon={Check} tone={QUIET}>
                <details>
                  <summary className="cursor-pointer font-semibold">Done ({done.length})</summary>
                  <ul className="mt-2 space-y-1.5">
                    {done.map((r, i) => (
                      <li key={i}>
                        {reminderLines(r)[0]} · {activityWhen(r)} · {r.person}
                      </li>
                    ))}
                  </ul>
                </details>
              </Entry>
            )}
          </ol>
          <fieldset disabled={saving} className="min-w-0 lg:col-start-1 lg:row-span-2 lg:row-start-1">
            {sections.map(([title, rows, tag]) => {
              const changing = editing.includes(title);
              const canEdit = data && (rows.length === 0 || rows.some((r) => r[2]));
              return (
                <Section key={title} title={title} tag={tag} rows={rows} editing={changing} onEdit={canEdit ? () => edit(title) : undefined} className={title === 'Follow-up' ? 'follow-ups' : ''}>
                  {title === 'Follow-up' && followUpBox(changing)}
                  {title === 'Notes' && (
                    <div className="px-[20px] py-1">
                      {changing && <div className="pt-3">{lines('comment', 'Add a note')}</div>}
                      <LeadNotes notes={notes} />
                    </div>
                  )}
                </Section>
              );
            })}
          </fieldset>
          <div className="min-w-0 lg:col-start-2">
            {data && <ol>{activity(history.slice(0, LATEST))}</ol>}
            {history.length > LATEST && (
              <button type="button" onClick={() => setTab('History')} className="ml-11 text-[13px] font-semibold text-[var(--primary)] cursor-pointer">
                See all {history.length}
              </button>
            )}
          </div>
        </div>
      )}

      {tab === 'Calls' && <LeadCallLogsTab leadIdOrToken={token} callText={callText} showText />}
      {tab === 'Documents' && <LeadDocumentList leadId={token} />}
      {tab === 'Emails' && (
        <>
          {gmail && (
            <LeadEmailForm
              lead={lead}
              from={gmail}
              onClose={() => setGmail('')}
              onSent={async (email) => {
                await rememberEmail(email);
                void log(`Email sent: ${email.subject}`, `Sent to ${email.to}`).then(refresh);
              }}
            />
          )}
          <LeadEmailList {...emails} />
        </>
      )}

      {tab === 'History' && !data && waiting}
      {tab === 'History' && data && (
        <>
          <label className="card mb-4 flex h-9 items-center gap-2 px-3 text-[13px] text-[var(--muted)] sm:max-w-[360px]">
            Filter
            <input type="text" value={find} onChange={(e) => setFind(e.target.value)} className="min-w-0 flex-1 !border-0 !bg-transparent !p-0 !shadow-none !outline-none" />
            <Search size={16} className="shrink-0" />
          </label>
          {found.length === 0 && <p className="py-8 text-center text-[13px] text-slate-500">Nothing found</p>}
          <ol className="md:hidden">{activity(found)}</ol>
          <div className={`card hidden overflow-hidden ${found.length ? 'md:block' : ''}`}>
            <table className="w-full table-fixed text-left text-[13px]">
              <thead className="border-b border-slate-200 text-[var(--muted)]">
                <tr>
                  <th className="w-[21%] px-5 py-2.5 font-medium">Date</th>
                  <th className="w-[21%] px-5 py-2.5 font-medium">Created by</th>
                  <th className="w-[23%] px-5 py-2.5 font-medium">Event type</th>
                  <th className="px-5 py-2.5 font-medium">Description</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {found.map((h, i) => {
                  const { kind, title, text } = historyText(h, nameOf);
                  return (
                    <tr key={i} className="align-top hover:bg-slate-50">
                      <td className="px-5 py-2.5">
                        {timeAgo(h.at)}
                        <span className="block text-[12px] text-slate-500">{formatIndianDateTime(h.at)}</span>
                      </td>
                      <td className="break-words px-5 py-2.5">{who(h.person, 'flex-row-reverse')}</td>
                      <td className="break-words px-5 py-2.5">{title}</td>
                      <td className="whitespace-pre-line break-words px-5 py-2.5">{kind === 'created' ? createdText : text}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}

      {tab === 'General' && editing.length > 0 && (
        // On a phone it stands above the row of tabs at the bottom
        <div className="sticky bottom-[calc(53px+env(safe-area-inset-bottom))] z-30 -mx-3.5 flex justify-center gap-2.5 border-t border-slate-200 bg-white px-4 py-3 sm:-mx-[18px] md:bottom-0">
          <button type="button" disabled={saving} onClick={save} className="btn p min-w-[110px]">
            {saving ? 'Saving…' : 'Save'}
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={() => {
              setEditing([]);
              setEdits({});
            }}
            className="btn min-w-[110px]"
          >
            Cancel
          </button>
        </div>
      )}

      {/* Their own reminder; what somebody else has to do is a task */}
      <LeadReminderModal
        isOpen={popup === 'reminder'}
        onClose={() => setPopup(null)}
        candidateId={decryptLeadId(token) || token}
        candidateName={lead.customerName || 'Candidate'}
        candidateNumber={number && `Lead No ${number}`}
        onReminderSaved={refresh}
      />
      {popup === 'meet' && (
        <MeetModal
          lead={lead}
          leadId={token}
          googleEmail={gmail}
          onClose={() => setPopup(null)}
          onWhatsApp={(text) => {
            window.open(`https://wa.me/${phone}?text=${encodeURIComponent(text)}`, '_blank', 'noopener,noreferrer');
            void log('WhatsApp Outreach Initiated', `Sent personalized message to ${lead.phoneNumber}`);
          }}
          onEmailSent={rememberEmail}
          onDone={refresh}
        />
      )}
    </div>
  );
}
