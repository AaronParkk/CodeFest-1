import { FlaskConical } from 'lucide-react';

// Shown on the Dead Zone pages until the tract risk formula is recalibrated: the
// ACS shares it reads are fractions (0.21 = 21%) but the weights assume percents.
export default function ExperimentalScoreNote({ className = '' }: { className?: string }) {
  return (
    <div
      role="note"
      className={`flex items-start gap-2.5 rounded-2xl px-4 py-3 ${className}`}
      style={{ background: 'rgba(255,204,0,0.08)', border: '1px solid rgba(255,204,0,0.3)' }}
    >
      <FlaskConical size={15} className="mt-0.5 flex-shrink-0" style={{ color: '#FFCC00' }} aria-hidden="true" />
      <p className="text-xs leading-5" style={{ color: 'rgba(255,255,255,0.82)', fontFamily: 'DM Sans, sans-serif' }}>
        <span className="font-semibold" style={{ color: '#FFCC00' }}>Experimental score.</span>{' '}
        The connectivity risk score is being recalibrated. Use it to compare tracts roughly, not as a final measure of need.
      </p>
    </div>
  );
}
