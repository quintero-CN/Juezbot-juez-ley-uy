#!/usr/bin/env node
/**
 * probar-urls.mjs — comprueba qué URLs de IMPO existen y cuántos artículos traen.
 * No escribe nada: solo informa. Sirve para ampliar el catálogo sin inventar rutas.
 */

const CANDIDATAS = [
    ['codigo-ninez-adolescencia', 'https://www.impo.com.uy/bases/codigo-ninez-adolescencia/17823-2004'],
    ['codigo-tributario', 'https://www.impo.com.uy/bases/codigo-tributario/14306-1974'],
    ['codigo-procesal-penal', 'https://www.impo.com.uy/bases/codigo-procesal-penal/19293-2014'],
    ['codigo-comercio', 'https://www.impo.com.uy/bases/codigo-comercio/1618-1865'],
    ['codigo-penal-militar', 'https://www.impo.com.uy/bases/codigo-penal-militar/14157-1974'],
    ['ley-18620-tercerizaciones', 'https://www.impo.com.uy/bases/leyes/18620-2009'],
    ['ley-19889-uruguay-consideracion', 'https://www.impo.com.uy/bases/leyes/19889-2020'],
    ['ley-18331-datos-personales', 'https://www.impo.com.uy/bases/leyes/18331-2008'],
    ['ley-17940-violencia-domestica', 'https://www.impo.com.uy/bases/leyes/17940-2005'],
    ['ley-19580-procesal-penal-mod', 'https://www.impo.com.uy/bases/leyes/19580-2017'],
    ['codigo-ninez', 'https://www.impo.com.uy/bases/codigo-ninez/17823-2004'],
    ['ley-16343-concubinato', 'https://www.impo.com.uy/bases/leyes/16343-1992'],
    ['ley-17139-competencia', 'https://www.impo.com.uy/bases/leyes/17139-1999'],
    ['ley-18172-defensa-competencia', 'https://www.impo.com.uy/bases/leyes/18172-2007'],
    ['ley-19210-proteccion-consumidor', 'https://www.impo.com.uy/bases/leyes/19210-2014'],
    ['ley-17250-laboral', 'https://www.impo.com.uy/bases/leyes/17250-2000'],
    ['ley-18065-tercerizaciones', 'https://www.impo.com.uy/bases/leyes/18065-2006'],
    ['ley-19161-tercerizaciones', 'https://www.impo.com.uy/bases/leyes/19161-2013'],
    ['ley-16713-juicio-laboral', 'https://www.impo.com.uy/bases/leyes/16713-1995'],
    ['ley-18651-juicio-laboral', 'https://www.impo.com.uy/bases/leyes/18651-2010'],
    ['ley-19574-juicio-laboral', 'https://www.impo.com.uy/bases/leyes/19574-2017'],
    ['ley-18250-laboral', 'https://www.impo.com.uy/bases/leyes/18250-2008'],
    ['ley-16045-laboral', 'https://www.impo.com.uy/bases/leyes/16045-1989'],
    ['ley-12590-laboral', 'https://www.impo.com.uy/bases/leyes/12590-1958'],
    ['ley-10449-laboral', 'https://www.impo.com.uy/bases/leyes/10449-1943'],
    ['ley-18395-laboral', 'https://www.impo.com.uy/bases/leyes/18395-2008'],
    ['ley-17925-laboral', 'https://www.impo.com.uy/bases/leyes/17925-2005'],
    ['ley-18345-laboral', 'https://www.impo.com.uy/bases/leyes/18345-2008'],
    ['ley-18104-laboral', 'https://www.impo.com.uy/bases/leyes/18104-2007'],
    ['ley-19121-laboral', 'https://www.impo.com.uy/bases/leyes/19121-2013']
];

async function probar(id, url) {
    try {
        const ctrl = new AbortController();
        const t = setTimeout(() => ctrl.abort(), 20000);
        const res = await fetch(url, {
            headers: { 'User-Agent': 'Mozilla/5.0 (compatible; CerebroNico-RAG/1.0)' },
            signal: ctrl.signal
        });
        clearTimeout(t);
        if (!res.ok) return { id, url, estado: res.status, ok: false };
        const buf = Buffer.from(await res.arrayBuffer());
        const txt = buf.toString('latin1');
        const arts = (txt.match(/Art[íi]culo\s+\d+/gi) || []).length;
        return { id, url, estado: res.status, bytes: buf.length, arts, ok: arts > 5 };
    } catch (e) {
        return { id, url, estado: 'ERR', ok: false, error: e.message };
    }
}

const resultados = [];
for (const [id, url] of CANDIDATAS) {
    const r = await probar(id, url);
    resultados.push(r);
    const marca = r.ok ? '✓' : '✗';
    console.log(`${marca} ${id.padEnd(34)} ${String(r.estado).padEnd(5)} ${String(r.bytes || 0).padStart(8)}b  arts:${r.arts ?? 0}`);
    await new Promise((res) => setTimeout(res, 400));
}

const buenas = resultados.filter((r) => r.ok);
console.log('');
console.log(`VÁLIDAS: ${buenas.length}/${resultados.length}`);
console.log(JSON.stringify(buenas.map((r) => ({ id: r.id, url: r.url, arts: r.arts })), null, 2));
