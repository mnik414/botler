-- Businesses are never deleted; superadmin can only deactivate (suspend) them.
CREATE TRIGGER IF NOT EXISTS prevent_tenant_delete
BEFORE DELETE ON "Tenant"
BEGIN
    SELECT RAISE(ABORT, 'Tenant deletion is disabled; deactivate instead');
END;
