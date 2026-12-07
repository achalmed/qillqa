# =====================================================================
#  latex/Dockerfile  --  Motor documental de Qillqa
# ---------------------------------------------------------------------
#  TeX Live completo (incluye LuaLaTeX + fontspec) mas las dos unicas
#  dependencias externas de scripts/build.sh del Marco Documental:
#  bash (ya viene) y python3 (nombrado institucional del PDF).
#
#  El framework se monta en /framework en LECTURA-ESCRITURA
#  (docker-compose.yml). Hoy el contenedor no compila, solo espera:
#  la API compila en su propio proceso (docs/decisiones.md §Pendientes).
# =====================================================================
FROM texlive/texlive:latest

RUN apt-get update \
 && apt-get install -y --no-install-recommends python3 make \
 && rm -rf /var/lib/apt/lists/*

WORKDIR /data/documentos

CMD ["sleep", "infinity"]
