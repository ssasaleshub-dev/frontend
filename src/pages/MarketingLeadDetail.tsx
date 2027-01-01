import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Bell, Check, Flag, Info, Mail, MessageCircle, MessageSquareText, Pencil, Phone, Search, Send, UserRound, type LucideIcon } from 'lucide-react';
import callLogsService, { type CallLogDTO } from '../services/api/callLogsService';
import crmService from '../services/api/crmService';
import { notificationApiService } from '../services/api/notificationService';
import { reminderNotificationService } from '../services/reminderNotificationService';
import { seenLead } from '../services/savedLeads';
import { PAYMENT, saveLeadEdits, type LeadValues } from '../services/saveLeadEdits';
import { CANONICAL_LEAD_STATUSES, LEAD_CATEGORIES, PLATFORMS, categoryOf, visaTypeLabel } from '../config/constants';
import { useAlert } from '../context/AlertContext';
import { useAuth } from '../context/AuthContext';
import { useCallTexts } from '../hooks/useCallTexts';
import CallRecordingPlayer from '../components/calls/CallRecordingPlayer';
import LeadCallLogsTab from '../components/calls/LeadCallLogsTab';
import DateField from '../components/DateField';
import TimePicker12Hour from '../components/TimePicker12Hour';
import DistrictField from '../components/leads/DistrictField';
import { CallNote } from '../components/leads/LeadNotes';
import { LeadDocumentList, LeadEmailList } from '../components/leads/LeadRecordLists';
import StageBar from '../components/leads/StageBar';
import UserAvatar from '../components/UserAvatar';
import { formatIndianDate, formatIndianDateTime, formatIndianTime, timeAgo, toISTDateKey } from '../utils/dateTimeUtils';
import { allFollowUps, followUpTime, followUpWhen } from '../utils/followUps';
import { decryptLeadId, encryptLeadId } from '../utils/leadIdCrypto';
import { leadNo } from '../utils/leadNumber';
import { activityTitle, activityWhen, historyText, isOverdue, plainComment, stageLabel, type HistoryKind, type HistoryLine, type LeadOverview, type LeadReminder } from '../utils/leadOverview';
import { LEAD_QUALITIES, qualityOf } from '../utils/leadQuality';
import { LEAD_SOURCES, leadSourceOf } from '../utils/leadSource';
import { getOriginLabel, humanizeAnswer, parseFormResponses } from '../utils/metaLead';
import { SALUTATIONS } from '../utils/salutation';
import { findStaff, toLeadPeople, type StaffPerson } from '../utils/staffList';
import type { Lead } from '../types';

const TABS = ['General', 'Calls', 'Documents', 'Emails', 'History'] as const;
type Tab = (typeof TABS)[number];
const LATEST = 15; // history lines on the General tab; the History tab has all

const CARD = 'rounded-2xl border border-slate-200 bg-white';
const ROUND = 'grid h-10 w-10 shrink-0 place-items-center rounded-xl border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 cursor-pointer';
const LINE = 'absolute bg-slate-300';
const BOX = 'w-full rounded-[8px] border border-slate-300 bg-white px-3 py-2 text-[16px] text-slate-900 focus:border-blue-500 focus:outline-none sm:text-[15px]';
const CLOCK = '!h-[41px] !rounded-[8px] !border-slate-300 !bg-white';
const SMALL = 'h-8 rounded-[8px] border border-slate-300 bg-white px-3 text-[13px] text-slate-700 hover:bg-slate-50 cursor-pointer disabled:opacity-50';
const SAVE = 'rounded-[8px] bg-[#007aff] font-medium text-white cursor-pointer disabled:opacity-50';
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

/** A box on the left: its name with a line under it, then one field below the other. */
function Section({ title, rows, editing, onEdit }: { title: string; rows: Row[]; editing: boolean; onEdit?: () => void }) {
  return (
    <section id={title} className={`${CARD} scroll-mt-16 px-4 pb-5 pt-3.5`}>
      <div className="flex items-baseline justify-between gap-3 border-b border-slate-200 pb-3">
        <h2 className="text-[12px] font-semibold uppercase tracking-wide text-slate-700">{title}</h2>
        {onEdit && !editing && (
          <button type="button" onClick={onEdit} aria-label={`Edit ${title}`} className="text-[13px] text-slate-500 hover:text-[#007aff] cursor-pointer">
            Edit
          </button>
        )}
      </div>
      <dl className="mt-3.5 space-y-3">
        {rows.map(([label, value, input], i) => (
          <div key={i}>
            <dt className="text-[13px] text-slate-500">{label}</dt>
            {editing && input ? (
              <dd className="mt-1">{input}</dd>
            ) : (
              <dd className="mt-0.5 whitespace-pre-line break-words text-[15px] text-slate-900">{value || <span className="text-slate-400">Field is empty</span>}</dd>
            )}
          </div>
        ))}
      </dl>
    </section>
  );
}

/** A coloured name on the activity line: what is planned, and each day. */
function Mark({ color, first, children }: { color: string; first?: boolean; children: ReactNode }) {
  return (
    <li className="relative pb-3.5 pl-11 text-center">
      <span className={`${LINE} bottom-0 left-4 w-px ${first ? 'top-3' : 'top-0'}`} />
      <span className={`${LINE} left-4 right-0 top-3 h-px`} />
      <h2 className={`relative inline-block rounded-full px-4 text-[13px] font-semibold leading-6 text-white ${color}`}>{children}</h2>
    </li>
  );
}

/** A round icon on the activity line with its card. */
function Entry({ icon: Icon, tone, card = CARD, last, children }: { icon: LucideIcon; tone: string; card?: string; last?: boolean; children: ReactNode }) {
  return (
    <li className="relative flex gap-3 pb-3.5">
      <span className={`${LINE} left-4 top-0 w-px ${last ? 'h-4' : 'bottom-0'}`} />
      <span className={`${LINE} left-8 top-4 h-px w-3`} />
      <span className={`relative grid h-8 w-8 shrink-0 place-items-center rounded-full ${tone}`}>
        <Icon size={16} />
      </span>
      <div className={`${card} min-w-0 flex-1 px-4 py-3`}>{children}</div>
    </li>
  );
}

const QUIET = 'border border-slate-300 bg-white text-slate-500';
const BLUE = 'bg-[#007aff] text-white';

/** The first line of a card: what it is, when, and who. */
function Head({ title, time, strong, who }: { title: string; time?: string; strong?: boolean; who: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
      <p className={`min-w-0 break-words text-[14px] font-semibold ${strong ? 'text-slate-900' : 'text-slate-600'}`}>{title}</p>
      {time && <p className="text-[13px] text-slate-500">{time}</p>}
      <div className="ml-auto text-[13px] text-slate-500">{who}</div>
    </div>
  );
}

const dayTitle = (key: string): string => {
  const today = toISTDateKey(new Date());
  const yesterday = toISTDateKey(Date.now() - 86400000);
  return key === today ? 'Today' : key === yesterday ? 'Yesterday' : formatIndianDate(`${key}T12:00:00+05:30`);
};

/** The day of a reminder as a leaf of a calendar. */
function CalendarLeaf({ date, time }: { date: string; time: string }) {
  const part = (options: Intl.DateTimeFormatOptions) => new Date(`${date}T12:00:00+05:30`).toLocaleDateString('en-IN', { ...options, timeZone: 'Asia/Kolkata' });
  return (
    <div aria-hidden="true" className="hidden h-[88px] w-[88px] shrink-0 place-items-center rounded-xl bg-amber-100 min-[420px]:grid">
      <div className="w-[62px] overflow-hidden rounded-md border border-[#007aff] bg-white pb-1 text-center uppercase leading-tight">
        <div className="mb-0.5 h-2.5 bg-[#007aff]" />
        <p className="text-[18px] font-semibold text-slate-800">{part({ day: 'numeric' })}</p>
        <p className="text-[9px] text-slate-500">{part({ month: 'long' })}</p>
        <p className="text-[9px] text-[#007aff]">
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
  const [moved, setMoved] = useState<{ id: string; date: string; time: string; text: string } | null>(null); // the reminder that is being changed
  const [calls, setCalls] = useState<CallLogDTO[]>([]);
  const callText = useCallTexts(token);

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
    <button type="button" aria-label="Back" onClick={back} className={ROUND}>
      <ArrowLeft size={18} />
    </button>
  );
  const problem = error && (
    <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-[14px] text-red-700">
      {error}
      <button type="button" onClick={() => load()} className="font-semibold underline cursor-pointer">
        Try again
      </button>
    </div>
  );

  if (!lead) {
    return (
      <div className="space-y-4 p-3.5 sm:p-5">
        {backButton}
        {problem || <p className="py-12 text-center text-[14px] text-slate-500">Loading…</p>}
      </div>
    );
  }

  const number = leadNo(lead);
  const digits = String(lead.phoneNumber || '').replace(/\D/g, '');
  const phone = digits.length === 10 ? `91${digits}` : digits;
  const answer = (v: unknown) => (v == null ? '' : humanizeAnswer(String(v)));
  const budget = answer(lead.budgetRange || lead.clientBudget);
  const closing = lead.closingDate || lead.purchaseTimeline;
  const owner = findStaff(people, lead.assignedTo);
  const origin = getOriginLabel(lead.isOrganic);
  const createdText = `${number ? `Lead #${number}\n` : ''}Source: ${leadSourceOf(lead)}`;
  const answers = parseFormResponses(lead.metaFormResponses);
  const open = (data?.reminders || []).filter((r) => !r.done);
  const done = (data?.reminders || []).filter((r) => r.done);

  /** A name with its photo. The server sends names, so the photo is looked up by name too. */
  const who = (name?: string | null, order = '') =>
    name && (
      <span className={`inline-flex items-center gap-1.5 ${order}`}>
        {nameOf(name)}
        <UserAvatar person={findStaff(people, name) || people.find((p) => p.name === name)} name={nameOf(name)} />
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
    <input type={kind} aria-label={label} maxLength={255} value={typed(field)} onChange={(e) => type(field, e.target.value)} className={BOX} />
  );
  const lines = (field: string, label: string, most = 2000) => (
    <textarea rows={2} aria-label={label} maxLength={most} value={typed(field)} onChange={(e) => type(field, e.target.value)} className={BOX} />
  );
  /** A list to choose from. "Not set" is there only where nothing is set, or where it can be taken off again. */
  const choice = (field: string, label: string, options: (readonly [value: string, name: string])[], canTakeOff = false) => (
    <select aria-label={label} value={typed(field)} onChange={(e) => type(field, e.target.value)} className={BOX}>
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

  const sections: [string, Row[]][] = [
    [
      'Lead information',
      [
        ['Stage', stageLabel(lead.status), choice('status', 'Stage', CANONICAL_LEAD_STATUSES.map((s) => [s.value, s.label]))],
        ['Budget', budget && <span className="text-[22px] font-semibold">{budget}</span>, line('budgetRange', 'Budget')],
        ['Salutation', lead.salutation && `${lead.salutation}.`, choice('salutation', 'Salutation', SALUTATIONS.map((s) => [s, `${s}.`]), true)],
        ['Name', lead.customerName, contact(line('customerName', 'Name'))],
        ['Phone', phone ? <a href={`tel:+${phone}`} className="text-[#007aff] underline decoration-dashed underline-offset-4">{lead.phoneNumber}</a> : lead.phoneNumber, contact(line('phoneNumber', 'Phone', 'tel'))],
        ['Email', lead.email && <a href={`mailto:${lead.email}`} className="text-[#007aff]">{lead.email}</a>, contact(line('email', 'Email', 'email'))],
        ['Address', lead.address, lines('address', 'Address', 500)],
        ['City', lead.city || lead.location, contact(line('city', 'City'))],
        ['District', lead.district, <DistrictField key="district" value={typed('district')} onChange={(district) => type('district', district)} className={BOX} />],
        ['Lead number', number],
        ['Created on', formatIndianDateTime(lead.createdTime || lead.createdAt, { fallback: '' })],
      ],
    ],
    [
      'Source and comment',
      [
        ['Source', leadSourceOf(lead), choice('source', 'Source', LEAD_SOURCES.map((s) => [s, s]))],
        ['Platform', PLATFORMS[String(lead.platform || '').toUpperCase()]?.label || lead.platform],
        ['Lead type', origin.tone === 'unknown' ? '' : origin.text],
        ['Campaign', lead.campaignName],
        ['Ad set', lead.adSetName],
        ['Ad', lead.adName],
        ['Lead form', lead.leadFormName],
        [
          'Responsible person',
          lead.assignedTo && (
            <span className="mt-1 flex items-center gap-3 rounded-xl border border-slate-200 px-3 py-2.5">
              <UserAvatar person={owner} name={nameOf(lead.assignedTo)} size={34} />
              <span className="min-w-0">
                <span className="block truncate font-medium">{nameOf(lead.assignedTo)}</span>
                {owner && <span className="block text-[12px] text-slate-500">{owner.admin ? 'Admin' : 'Staff'}</span>}
              </span>
            </span>
          ),
        ],
        ['Lead quality', qualityOf(lead), choice('quality', 'Lead quality', LEAD_QUALITIES.map((q) => [q, q]), true)],
        ['Comment', plainComment(lead.notes).replace(/ · /g, '\n')],
        ...(editing.includes('Source and comment') ? [['Add a comment', '', lines('comment', 'Add a comment')] as Row] : []),
      ],
    ],
    [
      'Program',
      [
        ['Program', visaTypeLabel(lead.visaType), choice('visaType', 'Program', LEAD_CATEGORIES.map((c) => [c.type, c.label]))],
        ['Qualification', answer(lead.educationalQualification), line('educationalQualification', 'Qualification')],
        ['Percentage / CGPA', lead.studentPercentage || lead.cgpa, line('studentPercentage', 'Percentage / CGPA')],
        ['Age', answer(lead.age), line('age', 'Age')],
        ['Interested', answer(lead.areYouInterested), line('areYouInterested', 'Interested')],
        ['Working now', answer(lead.areYouWorking), line('areYouWorking', 'Working now')],
        ['Lead confirm', answer(lead.leadConfirm)],
        ['Payment status', PAYMENT[now.paymentStatus] || answer(lead.paymentStatus), choice('paymentStatus', 'Payment status', Object.entries(PAYMENT))],
        ['Payment details', lead.paymentDetails, line('paymentDetails', 'Payment details')],
        [
          'Closing date',
          closingDay ? formatIndianDate(`${closingDay}T12:00:00+05:30`) : closing,
          <DateField key="closing" aria-label="Closing date" value={typed('closingDate')} onChange={(day) => type('closingDate', day)} className={BOX} />,
        ],
      ],
    ],
    ...(answers.length ? [['Form answers', answers.map((a) => [a.label, humanizeAnswer(a.value)])] as [string, Row[]]] : []),
    ...(data
      ? [
          [
            'Follow-up',
            [
              ...(editing.includes('Follow-up') ? [['Reminder', 'A follow-up with a date and feedback sets a reminder by itself.']] : []),
              ...followUps.flatMap((f) => [
                [
                  `Follow-up ${f.step}`,
                  followUpWhen(f),
                  <div key={f.step} className="grid grid-cols-2 gap-2">
                    <DateField aria-label={`Follow-up ${f.step} date`} value={typed(`date${f.step}`)} onChange={(day) => type(`date${f.step}`, day)} className={BOX} />
                    <TimePicker12Hour value={typed(`time${f.step}`)} disabled={!typed(`date${f.step}`)} onChange={(time) => type(`time${f.step}`, time)} className={CLOCK} />
                  </div>,
                ],
                [`Follow-up ${f.step} feedback`, f.feedback, lines(`feedback${f.step}`, `Follow-up ${f.step} feedback`)],
              ]),
            ],
          ] as [string, Row[]],
        ]
      : []),
  ];

  const edit = (title: string) => setEditing((open) => (open.includes(title) ? open : [...open, title]));
  const refresh = () =>
    crmService
      .getLeadOverview(token)
      .then((d) => setLoaded({ token, data: d }))
      .catch(() => {})
      .then(() => window.dispatchEvent(new CustomEvent('crm-data-updated')));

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
    } else setMoved({ id: r.id!, date: r.date, time: (r.time || '09:00').slice(0, 5), text: r.text || '' });
  };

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
      <Mark key={day} color="bg-[#007aff]">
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
            <div className="whitespace-pre-line break-words text-[14px] text-slate-700 [&>*]:mt-1.5">
              {kind === 'call' && (
                <p>
                  Customer <span className="font-semibold text-slate-900">{lead.customerName}</span> {lead.phoneNumber}
                </p>
              )}
              {change ? (
                <p className="flex flex-wrap items-center gap-2 text-[13px]">
                  <span className="rounded-full bg-slate-100 px-2.5 py-1">{change[0]}</span>→<span className="rounded-full bg-slate-100 px-2.5 py-1">{change[1]}</span>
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
  const waiting = <p className="pb-3.5 pl-11 text-[13px] text-slate-500">{error ? 'Not loaded' : 'Loading…'}</p>;

  return (
    <div className="mx-auto max-w-[1440px] space-y-4 p-3.5 pb-8 sm:p-5">
      <header className="flex items-center gap-3">
        {backButton}
        <h1 className="min-w-0 flex-1 break-words text-[18px] font-bold leading-snug text-slate-900 sm:text-[22px]">
          Lead {number && `#${number}`} <span className="font-medium text-slate-600">{lead.customerName}</span>
        </h1>
        <div className="flex shrink-0 gap-2">
          {phone && (
            <a href={`tel:+${phone}`} aria-label="Call" title="Call" className={ROUND}>
              <Phone size={17} />
            </a>
          )}
          {lead.email && (
            <a href={`mailto:${lead.email}`} aria-label="Email" title="Email" className={`${ROUND} max-sm:hidden`}>
              <Mail size={17} />
            </a>
          )}
          {phone && (
            <a href={`https://wa.me/${phone}`} target="_blank" rel="noreferrer" aria-label="WhatsApp" title="WhatsApp" className={ROUND}>
              <MessageCircle size={17} />
            </a>
          )}
        </div>
      </header>

      {problem}

      <StageBar status={lead.status} />

      <div role="tablist" className="flex gap-1 overflow-x-auto">
        {TABS.map((t) => (
          <button
            key={t}
            type="button"
            role="tab"
            aria-selected={tab === t}
            onClick={() => setTab(t)}
            className={`h-9 shrink-0 rounded-lg border px-3 text-[15px] cursor-pointer max-sm:px-2 max-sm:text-[14px] ${tab === t ? 'border-blue-200 bg-blue-50 text-[#007aff]' : 'border-transparent text-slate-600 hover:text-slate-900'}`}
          >
            {t}
          </button>
        ))}
      </div>

      {tab === 'General' && (
        // On a phone: what comes next, then the fields, then the history
        <div className="grid gap-y-4 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:grid-rows-[auto_1fr] lg:gap-x-5 lg:gap-y-0">
          <ol className="lg:col-start-2">
            <Mark first color="bg-emerald-700">
              Things to do
            </Mark>
            {!data && <li>{waiting}</li>}
            {data && open.length === 0 && (
              <Entry icon={Check} tone={QUIET}>
                <p className="text-[14px] text-slate-500">Nothing planned</p>
              </Entry>
            )}
            {open.map((r, i) => (
              <Entry key={i} icon={Check} tone="bg-amber-500 text-white" card="rounded-2xl border border-amber-200 bg-amber-50">
                <Head strong title={activityTitle(r)} who={who(r.person)} />
                <div className="mt-2.5 flex gap-3.5">
                  <CalendarLeaf date={r.date} time={activityWhen(r).split(', ')[1]} />
                  <div className="min-w-0">
                    <p className="inline-flex flex-wrap items-center gap-x-1.5 rounded-lg bg-amber-100 px-3 py-1.5 text-[13px] text-slate-600">
                      Deadline
                      <span className={`font-medium ${isOverdue(r) ? 'text-red-700' : 'text-slate-900'}`}>
                        {activityWhen(r)}
                        {isOverdue(r) && ' (overdue)'}
                      </span>
                      <Bell size={14} />
                    </p>
                    {r.text && <p className="mt-2 whitespace-pre-line break-words text-[14px] text-slate-700">{r.text}</p>}
                  </div>
                </div>
                {r.id && moved?.id !== r.id && (
                  <div className="mt-3 flex gap-2">
                    <button type="button" disabled={saving} onClick={() => changeReminder(notificationApiService.completeEvent(r.id!))} className={SMALL}>
                      Completed
                    </button>
                    <button type="button" disabled={saving} onClick={() => editReminder(r)} className={SMALL}>
                      Edit
                    </button>
                  </div>
                )}
                {moved && moved.id === r.id && (
                  <fieldset disabled={saving} className="mt-3 min-w-0 space-y-2">
                    <div className="grid grid-cols-2 gap-2">
                      <DateField required aria-label="Date" value={moved.date} onChange={(date) => setMoved({ ...moved, date })} className={BOX} />
                      <TimePicker12Hour value={moved.time} onChange={(time) => setMoved({ ...moved, time })} className={CLOCK} />
                    </div>
                    <textarea rows={2} aria-label="What to do" maxLength={2000} value={moved.text} onChange={(e) => setMoved({ ...moved, text: e.target.value })} className={BOX} />
                    <div className="flex gap-2">
                      <button
                        type="button"
                        disabled={!moved.date}
                        onClick={() => changeReminder(notificationApiService.updateEvent(moved.id, { eventDate: moved.date, eventTime: moved.time, description: moved.text.trim() }))}
                        className={`${SAVE} h-8 px-3.5 text-[13px]`}
                      >
                        {saving ? 'Saving…' : 'Save'}
                      </button>
                      <button type="button" onClick={() => setMoved(null)} className={SMALL}>
                        Cancel
                      </button>
                    </div>
                  </fieldset>
                )}
              </Entry>
            ))}
            {done.length > 0 && (
              <Entry icon={Check} tone={QUIET}>
                <details className="text-[14px] text-slate-600">
                  <summary className="cursor-pointer font-semibold">Done ({done.length})</summary>
                  <ul className="mt-2 space-y-1.5">
                    {done.map((r, i) => (
                      <li key={i}>
                        {activityTitle(r)} · {activityWhen(r)} · {r.person}
                      </li>
                    ))}
                  </ul>
                </details>
              </Entry>
            )}
          </ol>
          <fieldset disabled={saving} className="min-w-0 space-y-4 lg:col-start-1 lg:row-span-2 lg:row-start-1">
            {sections.map(([title, rows]) => (
              <Section key={title} title={title} rows={rows} editing={editing.includes(title)} onEdit={data && rows.some((r) => r[2]) ? () => edit(title) : undefined} />
            ))}
          </fieldset>
          <div className="lg:col-start-2">
            {data && <ol>{activity(history.slice(0, LATEST))}</ol>}
            {history.length > LATEST && (
              <button type="button" onClick={() => setTab('History')} className="ml-11 text-[14px] font-semibold text-[#007aff] cursor-pointer">
                See all {history.length}
              </button>
            )}
          </div>
        </div>
      )}

      {tab === 'Calls' && <LeadCallLogsTab leadIdOrToken={token} callText={callText} showText />}
      {tab === 'Documents' && <LeadDocumentList leadId={token} />}
      {tab === 'Emails' && <LeadEmailList leadId={token} />}

      {tab === 'History' && !data && waiting}
      {tab === 'History' && data && (
        <>
          <label className="flex h-10 items-center gap-2 rounded-[10px] border border-slate-200 bg-white px-3 text-[14px] text-slate-500 sm:max-w-[360px]">
            Filter
            <input type="text" value={find} onChange={(e) => setFind(e.target.value)} className="min-w-0 flex-1 !border-0 !bg-transparent !p-0 text-[16px] text-slate-900 !shadow-none !outline-none sm:text-[14px]" />
            <Search size={16} className="shrink-0" />
          </label>
          {found.length === 0 && <p className="py-8 text-center text-[14px] text-slate-500">Nothing found</p>}
          <ol className="md:hidden">{activity(found)}</ol>
          <div className={`${CARD} hidden overflow-hidden ${found.length ? 'md:block' : ''}`}>
            <table className="w-full table-fixed text-left text-[14px] text-slate-700">
              <thead className="border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="w-[21%] px-4 py-3.5 font-medium">Date</th>
                  <th className="w-[21%] px-4 py-3.5 font-medium">Created by</th>
                  <th className="w-[23%] px-4 py-3.5 font-medium">Event type</th>
                  <th className="px-4 py-3.5 font-medium">Description</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {found.map((h, i) => {
                  const { kind, title, text } = historyText(h, nameOf);
                  return (
                    <tr key={i} className="align-top hover:bg-slate-50">
                      <td className="px-4 py-3.5">
                        {timeAgo(h.at)}
                        <span className="block text-[12px] text-slate-500">{formatIndianDateTime(h.at)}</span>
                      </td>
                      <td className="break-words px-4 py-3.5">{who(h.person, 'flex-row-reverse')}</td>
                      <td className="break-words px-4 py-3.5">{title}</td>
                      <td className="whitespace-pre-line break-words px-4 py-3.5">{kind === 'created' ? createdText : text}</td>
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
        <div className="sticky bottom-[calc(53px+env(safe-area-inset-bottom))] z-30 -mx-3.5 flex justify-center gap-2.5 border-t border-slate-200 bg-white px-4 py-3 sm:-mx-5 md:bottom-0">
          <button type="button" disabled={saving} onClick={save} className={`${SAVE} h-10 min-w-[110px] px-5 text-[15px]`}>
            {saving ? 'Saving…' : 'Save'}
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={() => {
              setEditing([]);
              setEdits({});
            }}
            className="h-10 min-w-[110px] rounded-[8px] border border-slate-300 bg-white px-5 text-[15px] text-slate-700 cursor-pointer disabled:opacity-50"
          >
            Cancel
          </button>
        </div>
      )}
    </div>
  );
}
