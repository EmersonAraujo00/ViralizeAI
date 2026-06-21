#!/usr/bin/env node
// Build script - garante que public/app/index.html existe
// Executado automaticamente pelo Vercel antes do deploy
const fs   = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');

// Fontes candidatas em ordem de preferencia
const SOURCES = [
  path.join(ROOT, 'public', 'app', 'index.html'),
  path.join(ROOT, 'public', 'index.html'),
  path.join(ROOT, 'viralize-ai-saas-evolucao-completa.html'),
];

// Destinos finais
const DEST = [
  path.join(ROOT, 'public', 'app', 'index.html'),
  path.join(ROOT, 'public', 'index.html'),
];

// Encontra primeira fonte disponivel
const src = SOURCES.find(f => fs.existsSync(f));

if (!src) {
  console.error('[ERRO] Nenhum arquivo HTML fonte encontrado. Verifique o repositorio.');
  process.exit(1);
}

console.log('[OK] Fonte:', src);

DEST.forEach(function(dest) {
  if (dest === src) {
    console.log('[SKIP] Destino igual a fonte:', dest);
    return;
  }
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.copyFileSync(src, dest);
  console.log('[OK] Copiado ->', dest);
});

// Copia paginas legais se existirem
var legalSrc = path.join(ROOT, 'public', 'legal');
if (fs.existsSync(legalSrc)) {
  console.log('[OK] Pasta legal/ encontrada:', legalSrc);
}

console.log('\n[BUILD] Concluido. Arquivos prontos para Vercel.\n');
