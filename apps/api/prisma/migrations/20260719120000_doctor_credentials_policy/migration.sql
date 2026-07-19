-- "Minhas credenciais" (docs/superpowers/specs/2026-07-18-credencial-upload-design.md)
-- precisa agregar credenciais do médico em QUALQUER hospital, mas RLS
-- escopa uma transação a um único organization_id por vez. Mesma
-- solução já usada em 20260710223000_doctor_calendar_policy: uma
-- policy adicional (permissiva, combinada por OR com tenant_isolation)
-- que libera SELECT apenas para as linhas do PRÓPRIO médico
-- autenticado, independente do hospital -- nunca abre acesso a dados
-- de outro médico nem a operações de escrita.

CREATE POLICY doctor_self_credentials ON "credentials"
  FOR SELECT
  USING (doctor_profile_id = current_setting('app.current_doctor_profile_id', true));
