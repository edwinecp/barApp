-- El salón que elige el mesero vale para toda la noche: aunque salga y vuelva a entrar no puede cambiarlo
ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS salon_noche DATE;
