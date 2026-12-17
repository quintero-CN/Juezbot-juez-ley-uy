// Diagnóstico: ¿cómo busca IMPO? ¿Hay un endpoint JSON detrás del buscador?
// Uso: node scripts/probar-busqueda-impo.mjs
const URL_BUSQUEDA = 'https://www.impo.com.uy/busqueda/?texto=hurto';

const res = await fetch(URL_BUSQUEDA);
const html = await res.text();
console.log('status:', res.status, '| bytes:', html.length);

// 1) Scripts cargados
const scripts = [...html.matchAll(/<script[^>]*src=["']([^"']+)["']/gi)].map(m => m[1]);
console.log('\n--- SCRIPTS (' + scripts.length + ') ---');
scripts.slice(0, 25).forEach(s => console.log('  ' + s));

// 2) Formulario de búsqueda
const forms = [...html.matchAll(/<form[^>]*>/gi)].map(m => m[0]);
console.log('\n--- FORMS (' + forms.length + ') ---');
forms.slice(0, 5).forEach(f => console.log('  ' + f.slice(0, 200)));

// 3) Posibles endpoints AJAX / API
const endpoints = [...new Set(
    [...html.matchAll(/["']([^"']*(?:api|ajax|search|buscar|solr|elastic|json)[^"']*)["']/gi)]
        .map(m => m[1])
        .filter(u => u.length < 200)
)];
console.log('\n--- POSIBLES ENDPOINTS (' + endpoints.length + ') ---');
endpoints.slice(0, 20).forEach(e => console.log('  ' + e));

// 4) ¿Aparece la palabra hurto en el HTML?
console.log('\n¿contiene "hurto"?', /hurto/i.test(html));

// 5) Enlaces a /bases/
const enlaces = [...html.matchAll(/href=["']([^"']*\/bases\/[^"']+)["']/gi)].map(m => m[1]);
console.log('enlaces a /bases/:', enlaces.length);
[...new Set(enlaces)].slice(0, 10).forEach(e => console.log('  ' + e));
