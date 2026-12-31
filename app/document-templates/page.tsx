'use client';

import { DesignTemplateGallery } from '@/components/document-template/gallery/DesignTemplateGallery';
import { downloadTemplatePdf } from '@/lib/platform/client';

export default function DocumentTemplatesPage() {
  return (
    <DesignTemplateGallery
      onDownloadPdf={(template) => downloadTemplatePdf(template.id, {}, template.name)}
    />
  );
}
