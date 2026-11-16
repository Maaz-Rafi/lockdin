'use client';

import Dialog from './Dialog';
import FeedbackForm, { type ReportContext } from './FeedbackForm';

export default function FeedbackDialog({ context, onClose }: { context: ReportContext; onClose: () => void }) {
  return <Dialog title="Report an Issue" onClose={onClose}><FeedbackForm context={context} onClose={onClose} /></Dialog>;
}
