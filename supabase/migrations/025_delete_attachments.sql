-- 025: attached bills/photos can be deleted by the person who uploaded them,
-- or by an admin (settings.manage). The API also removes the file from
-- Cloudinary. The audit trigger on file_attachments records the delete.

grant delete on public.file_attachments to authenticated;

drop policy if exists files_delete on public.file_attachments;
create policy files_delete on public.file_attachments for delete to authenticated
  using (
    public.is_festival_member(festival_id)
    and (uploaded_by = auth.uid() or public.has_permission(festival_id, 'settings.manage'))
  );
