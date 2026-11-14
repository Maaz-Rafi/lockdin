CREATE TABLE public.syllabus_documents (
  id uuid PRIMARY KEY,
  upload_revision_id uuid NOT NULL,
  subject_id uuid NOT NULL,
  exam_type text NOT NULL CHECK (exam_type IN ('mid_sem','end_sem')),
  previous_document_id uuid,
  file_name text NOT NULL,
  file_size integer NOT NULL CHECK (file_size BETWEEN 1 AND 20971520),
  file_kind text NOT NULL CHECK (file_kind IN ('pdf','docx','odt','txt','pptx','xlsx')),
  authorized_by text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  verified_at timestamptz
);
ALTER TABLE public.syllabus_documents ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.syllabus_documents FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.syllabus_documents TO service_role;

ALTER TABLE public.syllabus_revisions
  ADD COLUMN document_id uuid REFERENCES public.syllabus_documents(id);
CREATE INDEX syllabus_document_reference_idx ON public.syllabus_revisions(document_id)
  WHERE document_id IS NOT NULL;

INSERT INTO storage.buckets(id, name, public, file_size_limit)
VALUES ('syllabus-documents', 'syllabus-documents', false, 20971520);
CREATE POLICY protect_syllabus_documents ON storage.objects AS RESTRICTIVE FOR ALL TO anon, authenticated
USING (bucket_id <> 'syllabus-documents') WITH CHECK (bucket_id <> 'syllabus-documents');

CREATE FUNCTION lockdin_private.check_syllabus_document()
RETURNS trigger LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF NEW.document_id IS DISTINCT FROM OLD.document_id AND (OLD.status <> 'draft' OR NEW.status <> 'draft') THEN
      RAISE EXCEPTION 'Only draft syllabus attachments can change';
    END IF;
    IF OLD.document_id IS NOT NULL AND
      (NEW.subject_id, NEW.exam_type) IS DISTINCT FROM (OLD.subject_id, OLD.exam_type) THEN
      RAISE EXCEPTION 'Remove the syllabus document before changing the subject or exam';
    END IF;
  END IF;
  IF NEW.document_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.syllabus_documents d
    WHERE d.id = NEW.document_id AND d.subject_id = NEW.subject_id
      AND d.exam_type = NEW.exam_type AND d.verified_at IS NOT NULL
  ) THEN
    RAISE EXCEPTION 'The syllabus document is not verified for this subject and exam';
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION lockdin_private.check_syllabus_document() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER check_syllabus_document BEFORE INSERT OR UPDATE OF document_id, subject_id, exam_type
ON public.syllabus_revisions FOR EACH ROW EXECUTE FUNCTION lockdin_private.check_syllabus_document();

CREATE FUNCTION public.set_syllabus_document(p_revision uuid, p_document uuid, p_expected uuid, p_actor text)
RETURNS boolean LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE revision public.syllabus_revisions;
BEGIN
  SELECT * INTO revision FROM public.syllabus_revisions WHERE id = p_revision FOR UPDATE;
  IF NOT FOUND OR revision.status <> 'draft' THEN RETURN false; END IF;
  IF revision.document_id IS NOT DISTINCT FROM p_document THEN RETURN true; END IF;
  IF revision.document_id IS DISTINCT FROM p_expected THEN RETURN false; END IF;
  IF p_document IS NOT NULL THEN
    UPDATE public.syllabus_documents SET verified_at = now()
    WHERE id = p_document AND upload_revision_id = p_revision AND authorized_by = p_actor
      AND subject_id = revision.subject_id AND exam_type = revision.exam_type
      AND previous_document_id IS NOT DISTINCT FROM revision.document_id AND verified_at IS NULL;
    IF NOT FOUND THEN RETURN false; END IF;
  END IF;
  UPDATE public.syllabus_revisions SET document_id = p_document WHERE id = p_revision;
  INSERT INTO public.learning_audit_logs(actor, action, entity_type, entity_id)
  VALUES (p_actor, CASE WHEN p_document IS NULL THEN 'remove-document' ELSE 'attach-document' END,
    'syllabi', p_revision::text);
  RETURN true;
END $$;
REVOKE ALL ON FUNCTION public.set_syllabus_document(uuid,uuid,uuid,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.set_syllabus_document(uuid,uuid,uuid,text) TO service_role;

CREATE OR REPLACE FUNCTION public.publish_syllabus(p_id uuid)
RETURNS void LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE revision public.syllabus_revisions;
BEGIN
  SELECT * INTO revision FROM public.syllabus_revisions WHERE id = p_id FOR UPDATE;
  IF NOT FOUND OR revision.status <> 'draft' THEN RAISE EXCEPTION 'Only drafts can be published'; END IF;
  PERFORM 1 FROM public.subjects WHERE id = revision.subject_id FOR UPDATE;
  IF revision.document_id IS NULL AND NOT EXISTS (
    SELECT 1 FROM public.syllabus_items WHERE syllabus_id = revision.id AND included
  ) THEN
    RAISE EXCEPTION 'Syllabus needs a verified document or included coverage';
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.syllabus_items i
    JOIN public.topics t ON t.id = i.topic_id
    JOIN public.units u ON u.id = t.unit_id
    WHERE i.syllabus_id = revision.id AND
      (u.subject_id <> revision.subject_id OR t.status <> 'published' OR u.status <> 'published')
  ) THEN
    RAISE EXCEPTION 'Coverage must belong to published chapters and topics in this subject';
  END IF;
  UPDATE public.syllabus_revisions SET status = 'archived'
  WHERE subject_id = revision.subject_id AND exam_type = revision.exam_type AND status = 'published';
  UPDATE public.syllabus_revisions SET status = 'published' WHERE id = revision.id;
END $$;
