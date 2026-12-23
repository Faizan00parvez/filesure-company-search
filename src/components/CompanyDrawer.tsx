import { Dropdown } from './Dropdown';
import { useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { motion } from 'motion/react';
import { X } from 'lucide-react';
import type { IndexedCompany } from '../types/company';
import { formatDate, formatInrExact } from '../lib/format';
import { CopyButton } from './CopyButton';
import { Dialog } from './Dialog';
import { StatusDot } from './StatusDot';

interface DrawerProps {
  company: IndexedCompany;
  companies: IndexedCompany[];
  desktop: boolean;
  paneRef: RefObject<HTMLElement | null>;
  onClose: () => void;
}

function facts(company: IndexedCompany) {
  return [
    ['State', company.state],
    ['Incorporated', formatDate(company.incorporated)],
    ['Paid-up capital', formatInrExact(company.paid_up_capital_inr)],
    ['Status', company.status],
    ['Former name', company.old_name || 'None recorded'],
  ];
}

function RecordDetails({ company, companies }: Pick<DrawerProps, 'company' | 'companies'>) {
  const siblings = companies.filter((other) =>
    other !== company && other.coreFamilyKey === company.coreFamilyKey
  );
  const [cin, setCin] = useState('');
  const other = siblings.find((item) => item.company_number === cin);
  const comparison = other && facts(other);
  const summary = [company.name, company.company_number, ...facts(company).map(
    ([label, value]) => `${label}: ${value}`
  )].join('\n');

  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.12 }}>
      <StatusDot status={company.status} className="text-sm" />
      <h2 className="mt-2 text-xl font-semibold text-balance">{company.name}</h2>
      <p className="mt-2 font-mono text-sm text-secondary">{company.company_number}</p>
      <div className="mt-4 flex flex-wrap gap-2">
        <CopyButton text={company.company_number} label="Copy CIN" />
        <CopyButton text={summary} label="Copy summary" />
      </div>
      {siblings.length > 0 && (
        <div className="mt-7 text-sm font-medium">
          <label htmlFor="compare-record" className="mb-2 block">Compare with a similar company</label>
          <Dropdown
            id="compare-record"
            label="Compare with a similar company"
            variant="compare"
            value={cin}
            onChange={setCin}
            options={[
              { value: '', label: 'Choose a record' },
              ...siblings.map((item) => ({
                value: item.company_number,
                label: `${item.state} · ${item.incorporatedYear} · ${item.company_number.slice(-6)}`,
              })),
            ]}
          />
        </div>
      )}
      {other && (
        <div className="mt-4 grid grid-cols-2 gap-3 text-sm font-medium" aria-live="polite">
          {[company, other].map((item) => (
            <div key={item.company_number}>
              {item.name}
              <p className="mt-1 font-mono text-xs break-all text-secondary">{item.company_number}</p>
            </div>
          ))}
        </div>
      )}
      <dl className="mt-5 divide-y divide-line border-t border-line text-sm tabular-nums">
        {facts(company).map(([label, value], i) => {
          const second = comparison?.[i][1];
          return (
            <div key={label} className="py-3">
              <dt className="mb-1 text-xs text-secondary">{label}</dt>
              <dd className="grid grid-cols-2 gap-3">
                <span className={other ? '' : 'col-span-2'}>{value}</span>
                {other && <span className={value === second ? '' : 'font-semibold text-accent'}>{second}</span>}
              </dd>
            </div>
          );
        })}
      </dl>
    </motion.div>
  );
}

export function CompanyDrawer({ company, companies, desktop, paneRef, onClose }: DrawerProps) {
  const scroll = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (scroll.current) scroll.current.scrollTop = 0;
  }, [company]);

  const content = (
    <section
      ref={paneRef}
      aria-label={`Company details for ${company.name}`}
      className="flex max-h-[88dvh] flex-col bg-white lg:h-full lg:max-h-full"
    >
      <div className="flex items-center justify-between border-b border-line py-2 pr-3 pl-5">
        <span className="text-sm font-medium text-secondary">Company details</span>
        <button aria-label="Close details" onClick={onClose} className="grid size-10 place-items-center rounded-lg hover:bg-subtle">
          <X size={19} aria-hidden="true" />
        </button>
      </div>
      <div ref={scroll} className="panel-scroll safe-bottom overflow-y-auto overscroll-contain p-5">
        <RecordDetails key={company.company_number} company={company} companies={companies} />
      </div>
    </section>
  );

  if (!desktop) {
    return (
      <Dialog label={company.name} onClose={onClose}
        className="fixed inset-x-0 top-auto bottom-0 mx-auto w-full max-w-lg overflow-hidden rounded-t-2xl text-ink">
        {content}
      </Dialog>
    );
  }

  return (
    <motion.aside
      initial={{ x: 32, opacity: 0 }}
      animate={{ x: 0, opacity: 1 }}
      exit={{ x: 32, opacity: 0 }}
      transition={{ duration: 0.18, ease: 'easeOut' }}
      className="company-panel fixed inset-y-0 right-0 z-30 w-md border-l border-line shadow-2xl"
    >
      {content}
    </motion.aside>
  );
}
