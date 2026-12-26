export type FormFieldType =
  | 'text'
  | 'textarea'
  | 'number'
  | 'email'
  | 'date'
  | 'select'
  | 'radio'
  | 'checkbox'
  | 'url';

export type FormAudience =
  | 'International Patient (Non-PHI)'
  | 'Hospital Partner Desk'
  | 'Travel & Logistics Coordinator'
  | 'Post-Trip Experience Survey';

export interface CustomFormField {
  id: string;
  label: string;
  type: FormFieldType;
  required: boolean;
  placeholder?: string;
  helperText?: string;
  options?: string[];
}

export interface CustomFormTemplate {
  id: string;
  title: string;
  description: string;
  audience: FormAudience;
  corridor: string;
  zeroPhiNotice: string;
  fields: CustomFormField[];
  createdByAgent: boolean;
  updatedAtIso: string;
}

export const FORM_FIELD_TYPES: Array<{ value: FormFieldType; label: string }> = [
  { value: 'text', label: 'Short Text' },
  { value: 'textarea', label: 'Long Answer' },
  { value: 'number', label: 'Number' },
  { value: 'email', label: 'Email' },
  { value: 'date', label: 'Date' },
  { value: 'select', label: 'Dropdown Select' },
  { value: 'radio', label: 'Single Choice (Radio)' },
  { value: 'checkbox', label: 'Checkbox Confirmation' },
  { value: 'url', label: 'Website / URL' },
];

export const FORM_AUDIENCES: FormAudience[] = [
  'International Patient (Non-PHI)',
  'Hospital Partner Desk',
  'Travel & Logistics Coordinator',
  'Post-Trip Experience Survey',
];

export const DEFAULT_ZERO_PHI_NOTICE =
  'Coordination & operational intake only. Do not enter medical records, lab results, prescriptions, diagnoses, passport numbers, or government IDs in this form.';

export const FORM_AGENT_STARTERS: Array<{
  id: string;
  label: string;
  audience: FormAudience;
  corridor: string;
  prompt: string;
}> = [
  {
    id: 'patient-prescreen',
    label: 'Patient Travel Pre-Screening (Non-PHI)',
    audience: 'International Patient (Non-PHI)',
    corridor: 'United States → India',
    prompt:
      'Create a non-PHI pre-screening form for prospective international patients evaluating orthopedic or dental coordination in India. Collect preferred home country, specialty category of interest, target travel window, passport validity status, companion availability, budget readiness band, and non-urgent confirmation. Strictly exclude medical records or clinical history.',
  },
  {
    id: 'hospital-sla-intake',
    label: 'Hospital International Desk Onboarding',
    audience: 'Hospital Partner Desk',
    corridor: 'All Corridors → India',
    prompt:
      'Create a hospital international desk onboarding form capturing hospital name, city, JCI/NABH accreditation status, flagship specialties, target quotation turnaround SLA in hours, transparent package price bands, international desk contact email, and whether they accept non-clinical pre-travel coordination leads.',
  },
  {
    id: 'post-trip-feedback',
    label: 'Post-Trip Coordination Feedback',
    audience: 'Post-Trip Experience Survey',
    corridor: 'United Kingdom → India',
    prompt:
      'Create a post-travel logistics feedback survey rating airport pickup clarity, quotation transparency vs final hospital invoice, coordinator responsiveness, accommodation convenience, and Net Promoter willingness to recommend—without asking for any clinical outcome details.',
  },
];

const PHI_WARNING_PATTERNS: Array<{ pattern: RegExp; reason: string }> = [
  { pattern: /\b(diagnosis|diagnoses|icd|symptom|symptoms|pathology)\b/i, reason: 'clinical diagnosis or symptoms' },
  { pattern: /\b(medical\s*record|mrn|ehr|emr|patient\s*id|health\s*record)\b/i, reason: 'medical record identifiers' },
  { pattern: /\b(prescription|medication|dosage|lab\s*result|blood\s*test|x-?ray|mri|scan)\b/i, reason: 'clinical reports or prescriptions' },
  { pattern: /\b(ssn|social\s*security|passport\s*number|national\s*id|aadhaar|dob|date\s*of\s*birth)\b/i, reason: 'sensitive government ID or DOB' },
  { pattern: /\b(insurance\s*policy|policy\s*number|credit\s*card|bank\s*account)\b/i, reason: 'financial or insurance account numbers' },
];

export function detectPotentialPhiFields(fields: CustomFormField[]): Array<{ fieldId: string; label: string; reason: string }> {
  const flags: Array<{ fieldId: string; label: string; reason: string }> = [];
  for (const field of fields) {
    const combined = `${field.label} ${field.placeholder || ''} ${field.helperText || ''}`;
    for (const rule of PHI_WARNING_PATTERNS) {
      if (rule.pattern.test(combined)) {
        flags.push({ fieldId: field.id, label: field.label, reason: rule.reason });
        break;
      }
    }
  }
  return flags;
}

const VALID_FIELD_TYPES = new Set<FormFieldType>(FORM_FIELD_TYPES.map((f) => f.value));

export function makeFieldId(label: string, idx: number): string {
  const slug = label
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 32);
  return slug ? `${slug}_${idx + 1}` : `field_${idx + 1}`;
}

export function sanitizeAgentGeneratedForm(raw: {
  id?: string;
  title?: unknown;
  description?: unknown;
  audience?: unknown;
  corridor?: unknown;
  zeroPhiNotice?: unknown;
  fields?: unknown;
  createdByAgent?: boolean;
}): CustomFormTemplate {
  const title = String(raw.title || 'Untitled Operational Form').trim().slice(0, 140) || 'Untitled Operational Form';
  const description = String(raw.description || '').trim().slice(0, 600);
  const audienceRaw = String(raw.audience || '') as FormAudience;
  const audience: FormAudience = FORM_AUDIENCES.includes(audienceRaw)
    ? audienceRaw
    : 'International Patient (Non-PHI)';
  const corridor = String(raw.corridor || 'United States → India').trim().slice(0, 80) || 'United States → India';
  const zeroPhiNotice =
    String(raw.zeroPhiNotice || DEFAULT_ZERO_PHI_NOTICE).trim().slice(0, 350) || DEFAULT_ZERO_PHI_NOTICE;

  const rawFields = Array.isArray(raw.fields) ? raw.fields.slice(0, 20) : [];
  const fields: CustomFormField[] = rawFields
    .map((item, idx): CustomFormField | null => {
      if (!item || typeof item !== 'object') return null;
      const rec = item as Record<string, unknown>;
      const label = String(rec.label || '').trim().slice(0, 120);
      if (!label) return null;
      const rawType = String(rec.type || 'text') as FormFieldType;
      const type: FormFieldType = VALID_FIELD_TYPES.has(rawType) ? rawType : 'text';
      const options =
        type === 'select' || type === 'radio'
          ? (Array.isArray(rec.options) ? rec.options : [])
              .map((o) => String(o || '').trim().slice(0, 80))
              .filter(Boolean)
              .slice(0, 12)
          : undefined;

      return {
        id: String(rec.id || makeFieldId(label, idx)).slice(0, 60),
        label,
        type,
        required: Boolean(rec.required),
        placeholder: String(rec.placeholder || '').trim().slice(0, 140),
        helperText: String(rec.helperText || '').trim().slice(0, 200),
        ...(options && options.length > 0 ? { options } : type === 'select' || type === 'radio' ? { options: ['Option 1', 'Option 2'] } : {}),
      };
    })
    .filter((f): f is CustomFormField => f !== null);

  return {
    id: raw.id || `frm-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    title,
    description,
    audience,
    corridor,
    zeroPhiNotice,
    fields:
      fields.length > 0
        ? fields
        : [
            {
              id: 'preferred_corridor_1',
              label: 'Preferred Origin Country',
              type: 'text',
              required: true,
              placeholder: 'e.g., United States',
              helperText: 'Non-clinical routing preference only',
            },
          ],
    createdByAgent: Boolean(raw.createdByAgent),
    updatedAtIso: new Date().toISOString(),
  };
}

export function createBlankForm(): CustomFormTemplate {
  return sanitizeAgentGeneratedForm({
    title: 'New Coordination Intake Form',
    description: 'Operational non-PHI intake template for pilot validation workflows.',
    audience: 'International Patient (Non-PHI)',
    corridor: 'United States → India',
    zeroPhiNotice: DEFAULT_ZERO_PHI_NOTICE,
    createdByAgent: false,
    fields: [
      {
        id: 'origin_country_1',
        label: 'Country of Departure',
        type: 'select',
        required: true,
        options: ['United States', 'United Kingdom', 'Canada', 'European Union', 'Middle East'],
        helperText: 'Used for corridor planning and travel support.',
      },
      {
        id: 'specialty_interest_2',
        label: 'Specialty Area of Interest',
        type: 'select',
        required: true,
        options: [
          'Orthopedics & Joint Replacement',
          'Dental & Implants',
          'Cardiac Consultation',
          'Ophthalmology',
          'Preventive Executive Health Check',
        ],
      },
      {
        id: 'target_window_3',
        label: 'Target Travel Month',
        type: 'date',
        required: false,
      },
      {
        id: 'non_urgent_confirm_4',
        label: 'I confirm this is a planned elective inquiry and not a medical emergency',
        type: 'checkbox',
        required: true,
      },
    ],
  });
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function exportFormAsMarkdown(form: CustomFormTemplate): string {
  const lines: string[] = [
    `# ${form.title}`,
    '',
    form.description ? `${form.description}\n` : '',
    `- **Audience:** ${form.audience}`,
    `- **Corridor:** ${form.corridor}`,
    `- **Privacy Rule:** ${form.zeroPhiNotice}`,
    '',
    '## Form Fields',
    '',
  ];

  form.fields.forEach((f, idx) => {
    const req = f.required ? 'Required' : 'Optional';
    lines.push(`${idx + 1}. **${f.label}** (${f.type}, ${req})`);
    if (f.helperText) lines.push(`   - Helper: ${f.helperText}`);
    if (f.options && f.options.length > 0) lines.push(`   - Choices: ${f.options.join(' | ')}`);
  });

  return lines.join('\n');
}

export function exportFormAsHtml(form: CustomFormTemplate): string {
  const fieldsHtml = form.fields
    .map((f) => {
      const reqAttr = f.required ? 'required' : '';
      const reqMark = f.required ? ' <span style="color:#dc2626">*</span>' : '';
      const helper = f.helperText
        ? `<div style="font-size:12px;color:#64748b;margin-top:4px;">${escapeHtml(f.helperText)}</div>`
        : '';

      let inputHtml = '';
      if (f.type === 'textarea') {
        inputHtml = `<textarea rows="3" placeholder="${escapeHtml(f.placeholder || '')}" ${reqAttr} style="width:100%;padding:8px 10px;border:1px solid #cbd5e1;border-radius:6px;font-family:inherit;"></textarea>`;
      } else if (f.type === 'select') {
        const opts = (f.options || [])
          .map((o) => `<option value="${escapeHtml(o)}">${escapeHtml(o)}</option>`)
          .join('');
        inputHtml = `<select ${reqAttr} style="width:100%;padding:8px 10px;border:1px solid #cbd5e1;border-radius:6px;background:#fff;"><option value="">Select...</option>${opts}</select>`;
      } else if (f.type === 'radio') {
        inputHtml = (f.options || [])
          .map(
            (o) =>
              `<label style="display:flex;align-items:center;gap:8px;font-size:14px;margin-top:6px;"><input type="radio" name="${escapeHtml(f.id)}" value="${escapeHtml(o)}" ${reqAttr} /> ${escapeHtml(o)}</label>`
          )
          .join('');
      } else if (f.type === 'checkbox') {
        inputHtml = `<label style="display:flex;align-items:center;gap:8px;font-size:14px;"><input type="checkbox" ${reqAttr} /> <span>${escapeHtml(f.label)}${reqMark}</span></label>`;
        return `<div style="margin-bottom:16px;">${inputHtml}${helper}</div>`;
      } else {
        inputHtml = `<input type="${escapeHtml(f.type)}" placeholder="${escapeHtml(f.placeholder || '')}" ${reqAttr} style="width:100%;padding:8px 10px;border:1px solid #cbd5e1;border-radius:6px;font-family:inherit;" />`;
      }

      return `<div style="margin-bottom:16px;">
        <label style="display:block;font-size:14px;font-weight:600;color:#0f172a;margin-bottom:6px;">${escapeHtml(f.label)}${reqMark}</label>
        ${inputHtml}
        ${helper}
      </div>`;
    })
    .join('\n');

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<title>${escapeHtml(form.title)} — MedTravel Intelligence</title>
</head>
<body style="font-family:system-ui,-apple-system,sans-serif;background:#f4f6fa;margin:0;padding:32px 16px;color:#0f172a;">
  <main style="max-width:680px;margin:0 auto;background:#fff;border:1px solid #e2e8f0;border-radius:10px;padding:28px;">
    <div style="font-size:11px;text-transform:uppercase;letter-spacing:0.06em;color:#475569;margin-bottom:8px;">
      ${escapeHtml(form.audience)} &middot; ${escapeHtml(form.corridor)}
    </div>
    <h1 style="margin:0 0 8px 0;font-size:22px;">${escapeHtml(form.title)}</h1>
    <p style="margin:0 0 18px 0;font-size:14px;color:#475569;">${escapeHtml(form.description)}</p>
    <div style="background:#fffbeb;border:1px solid #fde68a;border-radius:6px;padding:10px 12px;font-size:12px;color:#92400e;margin-bottom:20px;">
      <strong>Zero-PHI Notice:</strong> ${escapeHtml(form.zeroPhiNotice)}
    </div>
    <form>
      ${fieldsHtml}
      <button type="submit" style="margin-top:8px;background:#1d4ed8;color:#fff;border:none;border-radius:6px;padding:10px 18px;font-size:14px;font-weight:600;cursor:pointer;">
        Submit Intake
      </button>
    </form>
  </main>
</body>
</html>`;
}
