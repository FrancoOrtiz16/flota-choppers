ALTER TABLE public.feedbacks ADD COLUMN pdf_path text;
CREATE POLICY feedback_pdf_read ON storage.objects FOR SELECT TO authenticated USING (bucket_id='feedback-pdfs' AND public.is_active_staff());
CREATE POLICY feedback_pdf_write ON storage.objects FOR INSERT TO authenticated WITH CHECK (bucket_id='feedback-pdfs' AND public.is_active_staff());
CREATE POLICY feedback_pdf_update ON storage.objects FOR UPDATE TO authenticated USING (bucket_id='feedback-pdfs' AND public.is_active_staff()) WITH CHECK (bucket_id='feedback-pdfs' AND public.is_active_staff());
CREATE POLICY feedback_pdf_remove ON storage.objects FOR DELETE TO authenticated USING (bucket_id='feedback-pdfs' AND public.has_role(auth.uid(),'admin'));