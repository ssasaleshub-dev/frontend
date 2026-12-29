import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Bell, Check, Flag, Info, Mail, MessageCircle, MessageSquareText, Pencil, Phone, Send, UserRound, type LucideIcon } from 'lucide-react';
import crmService from '../services/api/crmService';
import { seenLead } from '../services/savedLeads';
import { PLATFORMS, visaTypeLabel } from '../config/constants';
import StageBar from '../components/leads/StageBar';
import UserAvatar from '../components/UserAvatar';
import { formatIndianDate, formatIndianDateTime, formatIndianTime, timeAgo, toISTDateKey } from '../utils/dateTimeUtils';
import { allFollowUps, followUpWhen } from '../utils/followUps';
import { decryptLeadId, encryptLeadId } from '../utils/leadIdCrypto';
import { leadNo } from '../utils/leadNumber';
import { activityTitle, activityWhen, historyText, isOverdue, plainComment, stageLabel, type HistoryKind, type HistoryLine, type LeadOverview } from '../utils/leadOverview';
import { qualityOf } from '../utils/leadQuality';
import { leadSourceOf } from '../utils/leadSource';
import { getOriginLabel, humanizeAnswer, parseFormResponses } from '../utils/metaLead';
import { findStaff, toLeadPeople, type StaffPerson } from '../utils/staffList';
import type { Lead } from '../types';

const TABS = ['General', 'History'] as const;
type Tab = (typeof TABS)[number];
const LATEST = 15; // history lines on the General tab; the History tab has all

const CARD = 'rounded-2xl border border-slate-200 bg-white';
const ROUND = 'grid h-10 w-10 shrink-0 place-items-center rounded-xl border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 cursor-pointer';
const LINE = 'absolute bg-slate-300';
const PAYMENT: Record<string, string> = { UNPAID: 'Not paid', PARTIAL: 'Partially paid', PAID: 'Fully paid' };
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

/** A box on the left: its name with a line under it, then one field below the other. */
function Section({ title, rows }: { title: string; rows: [string, ReactNode][] }) {
  return (
    <section className={`${CARD} px-4 pb-5 pt-3.5`}>
      <h2 className="border-b border-slate-200 pb-3 text-[12px] font-semibold uppercase tracking-wide text-slate-700">{title}</h2>
      <dl className="mt-3.5 space-y-3">
        {rows.map(([label, value], i) => (
          <div key={i}>
            <dt className="text-[13px] text-slate-500">{label}</dt>
            <dd className="mt-0.5 whitespace-pre-line break-words text-[15px] text-slate-900">{value || <span className="text-slate-400">Field is empty</span>}</dd>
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

/** One lead for the marketing team: everything known about it, and nothing to change. Staff and admins have CandidateDetail. */
export default function MarketingLeadDetail() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const token = encryptLeadId(decryptLeadId(id)) || id;
  const [loaded, setLoaded] = useState<{ token: string; data: LeadOverview } | null>(null);
  const [error, setError] = useState('');
  const [people, setPeople] = useState<StaffPerson[]>([]);
  const [tab, setTab] = useState<Tab>('General');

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

  const sections: [string, [string, ReactNode][]][] = [
    [
      'Lead information',
      [
        ['Stage', stageLabel(lead.status)],
        ['Budget', budget && <span className="text-[22px] font-semibold">{budget}</span>],
        ['Salutation', lead.salutation && `${lead.salutation}.`],
        ['Name', lead.customerName],
        ['Phone', phone ? <a href={`tel:+${phone}`} className="text-[#007aff] underline decoration-dashed underline-offset-4">{lead.phoneNumber}</a> : lead.phoneNumber],
        ['Email', lead.email && <a href={`mailto:${lead.email}`} className="text-[#007aff]">{lead.email}</a>],
        ['Address', lead.address],
        ['City', lead.city || lead.location],
        ['District', lead.district],
        ['Lead number', number],
        ['Created on', formatIndianDateTime(lead.createdTime || lead.createdAt, { fallback: '' })],
      ],
    ],
    [
      'Source and comment',
      [
        ['Source', leadSourceOf(lead)],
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
        ['Lead quality', qualityOf(lead)],
        ['Comment', plainComment(lead.notes).replace(/ · /g, '\n')],
      ],
    ],
    [
      'Program',
      [
        ['Program', visaTypeLabel(lead.visaType)],
        ['Qualification', answer(lead.educationalQualification)],
        ['Percentage / CGPA', lead.studentPercentage || lead.cgpa],
        ['Age', answer(lead.age)],
        ['Interested', answer(lead.areYouInterested)],
        ['Working now', answer(lead.areYouWorking)],
        ['Payment status', PAYMENT[String(lead.paymentStatus || '').toUpperCase()] || answer(lead.paymentStatus)],
        ['Payment details', lead.paymentDetails],
        ['Closing date', closing && /^\d{4}-\d{2}-\d{2}/.test(closing) ? formatIndianDate(`${closing.slice(0, 10)}T12:00:00+05:30`) : closing],
      ],
    ],
    ...(answers.length ? [['Form answers', answers.map((a) => [a.label, humanizeAnswer(a.value)])] as [string, [string, ReactNode][]]] : []),
    ...(data
      ? [
          [
            'Follow-up',
            allFollowUps(data.followUps).flatMap((f) => [
              [`Follow-up ${f.step}`, followUpWhen(f)],
              [`Follow-up ${f.step} feedback`, f.feedback],
            ]),
          ] as [string, [string, ReactNode][]],
        ]
      : []),
  ];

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
            </div>
          </Entry>
        );
      }),
    ]);
  };
  const createdText = `${number ? `Lead #${number}\n` : ''}Source: ${leadSourceOf(lead)}`;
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

      <div role="tablist" className="flex gap-1">
        {TABS.map((t) => (
          <button
            key={t}
            type="button"
            role="tab"
            aria-selected={tab === t}
            onClick={() => setTab(t)}
            className={`h-9 rounded-lg border px-3 text-[15px] cursor-pointer ${tab === t ? 'border-blue-200 bg-blue-50 text-[#007aff]' : 'border-transparent text-slate-600 hover:text-slate-900'}`}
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
          <div className="space-y-4 lg:col-start-1 lg:row-span-2 lg:row-start-1">
            {sections.map(([title, rows]) => (
              <Section key={title} title={title} rows={rows} />
            ))}
          </div>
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

      {tab === 'History' && !data && waiting}
      {tab === 'History' && data && (
        <>
          <ol className="md:hidden">{activity(history)}</ol>
          <div className={`${CARD} hidden overflow-hidden md:block`}>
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
                {history.map((h, i) => {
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
    </div>
  );
}
