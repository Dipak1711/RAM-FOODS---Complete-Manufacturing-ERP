import { useRef } from 'react';
import { Modal, toast } from './ui';
import { Icon } from './Icon';

export function DocViewer({ title, html, onClose }: { title: string; html: string; onClose: () => void }) {
  const ref = useRef<HTMLIFrameElement>(null);
  const print = () => { ref.current?.contentWindow?.focus(); ref.current?.contentWindow?.print(); };
  return (
    <Modal title={title} size="xl" onClose={onClose} footer={<>
      <button className="btn btn-ghost" onClick={onClose}>Close</button>
      <button className="btn btn-outline" onClick={() => { toast('In the print window, choose "Save as PDF" as the destination.', 'info'); print(); }}><Icon name="download" size={16} />Download PDF</button>
      <button className="btn btn-primary" onClick={print}><Icon name="print" size={16} />Print</button>
    </>}>
      <iframe ref={ref} className="doc-frame" title={title} srcDoc={html} />
    </Modal>
  );
}
