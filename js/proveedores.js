/**
 * proveedores.js — Lista de respaldo de proveedores de IA.
 *
 * La lista buena llega del servidor (/api/llm/proveedores), que es el mismo
 * catálogo que usa para llamar a cada API. Esta copia existe sólo para cuando
 * la app se abre sin servidor (por ejemplo, desde el sandbox :3500): así el
 * botón «Proveedores y API Key» nunca aparece vacío.
 *
 * Si agregás un proveedor en servidor/proveedores.cjs, agregalo también aquí.
 */

export const PROVEEDORES_RESPALDO = [
    { id: 'local', nombre: 'Motor local (sin clave)', grupo: 'Local', estilo: 'local', base: '', requiereClave: false, modelos: [], modeloDefecto: '', claveUrl: '', nota: 'Responde con el índice IMPO. Gratis y sin configuración.' },
    { id: 'gemini', nombre: 'Google Gemini', grupo: 'Grandes nubes', estilo: 'gemini', base: 'https://generativelanguage.googleapis.com/v1beta', requiereClave: true, modelos: ['gemini-2.5-flash', 'gemini-2.5-flash-lite', 'gemini-2.5-pro', 'gemini-2.0-flash', 'gemini-2.0-flash-lite'], modeloDefecto: 'gemini-2.5-flash', claveUrl: 'https://aistudio.google.com/apikey', nota: 'Clave de Google AI Studio (AIza…). Gratis: gemini-2.5-flash, gemini-2.5-flash-lite, gemini-2.0-flash y gemini-2.0-flash-lite.' },
    { id: 'openai', nombre: 'OpenAI', grupo: 'Grandes nubes', estilo: 'openai', base: 'https://api.openai.com/v1', requiereClave: true, modelos: ['gpt-4.1-mini', 'gpt-4.1', 'gpt-4o-mini', 'o4-mini'], modeloDefecto: 'gpt-4.1-mini', claveUrl: 'https://platform.openai.com/api-keys', nota: 'Clave sk-…' },
    { id: 'anthropic', nombre: 'Anthropic Claude', grupo: 'Grandes nubes', estilo: 'anthropic', base: 'https://api.anthropic.com/v1', requiereClave: true, modelos: ['claude-sonnet-4-5', 'claude-opus-4-1', 'claude-3-7-sonnet-latest', 'claude-3-5-haiku-latest'], modeloDefecto: 'claude-sonnet-4-5', claveUrl: 'https://console.anthropic.com/settings/keys', nota: 'Clave sk-ant-…' },
    { id: 'zai', nombre: 'Z.ai (GLM)', grupo: 'Grandes nubes', estilo: 'openai', base: 'https://api.z.ai/api/paas/v4', requiereClave: true, modelos: ['glm-4.6', 'glm-4.5-flash', 'glm-4.5', 'glm-4.5-air', 'glm-4.5-x', 'glm-4-plus', 'glm-4-flash'], modeloDefecto: 'glm-4.6', claveUrl: 'https://z.ai/manage-apikey/apikey-list', nota: 'glm-4.5-flash es la opción gratuita · Plan Coding: https://api.z.ai/api/coding/paas/v4 · China: https://open.bigmodel.cn/api/paas/v4' },
    { id: 'deepseek', nombre: 'DeepSeek', grupo: 'Grandes nubes', estilo: 'openai', base: 'https://api.deepseek.com/v1', requiereClave: true, modelos: ['deepseek-chat', 'deepseek-reasoner'], modeloDefecto: 'deepseek-chat', claveUrl: 'https://platform.deepseek.com/api_keys', nota: 'Clave sk-…' },
    { id: 'xai', nombre: 'xAI (Grok)', grupo: 'Grandes nubes', estilo: 'openai', base: 'https://api.x.ai/v1', requiereClave: true, modelos: ['grok-4', 'grok-3', 'grok-3-mini'], modeloDefecto: 'grok-3-mini', claveUrl: 'https://console.x.ai', nota: 'Clave xai-…' },
    { id: 'groq', nombre: 'Groq (rápido)', grupo: 'Rápidos y agregadores', estilo: 'openai', base: 'https://api.groq.com/openai/v1', requiereClave: true, modelos: ['llama-3.3-70b-versatile', 'llama-3.1-8b-instant', 'openai/gpt-oss-120b', 'qwen/qwen3-32b'], modeloDefecto: 'llama-3.3-70b-versatile', claveUrl: 'https://console.groq.com/keys', nota: 'Clave gsk_…' },
    { id: 'mistral', nombre: 'Mistral AI', grupo: 'Rápidos y agregadores', estilo: 'openai', base: 'https://api.mistral.ai/v1', requiereClave: true, modelos: ['mistral-large-latest', 'mistral-small-latest', 'open-mistral-nemo'], modeloDefecto: 'mistral-large-latest', claveUrl: 'https://console.mistral.ai/api-keys', nota: 'Clave de Mistral.' },
    { id: 'openrouter', nombre: 'OpenRouter (multi-modelo)', grupo: 'Rápidos y agregadores', estilo: 'openai', base: 'https://openrouter.ai/api/v1', requiereClave: true, modelos: ['openai/gpt-4.1-mini', 'anthropic/claude-sonnet-4.5', 'google/gemini-2.5-flash', 'z-ai/glm-4.6', 'z-ai/glm-4.5', 'z-ai/glm-4.5-air:free'], modeloDefecto: 'openai/gpt-4.1-mini', claveUrl: 'https://openrouter.ai/keys', nota: 'Una clave sk-or-… para cientos de modelos.' },
    { id: 'together', nombre: 'Together AI', grupo: 'Rápidos y agregadores', estilo: 'openai', base: 'https://api.together.xyz/v1', requiereClave: true, modelos: ['meta-llama/Llama-3.3-70B-Instruct-Turbo', 'Qwen/Qwen2.5-72B-Instruct-Turbo'], modeloDefecto: 'meta-llama/Llama-3.3-70B-Instruct-Turbo', claveUrl: 'https://api.together.xyz/settings/api-keys', nota: 'Modelos abiertos alojados.' },
    { id: 'fireworks', nombre: 'Fireworks AI', grupo: 'Rápidos y agregadores', estilo: 'openai', base: 'https://api.fireworks.ai/inference/v1', requiereClave: true, modelos: ['accounts/fireworks/models/llama-v3p3-70b-instruct'], modeloDefecto: 'accounts/fireworks/models/llama-v3p3-70b-instruct', claveUrl: 'https://fireworks.ai/account/api-keys', nota: 'El nombre del modelo lleva la ruta accounts/…' },
    { id: 'perplexity', nombre: 'Perplexity (con búsqueda web)', grupo: 'Rápidos y agregadores', estilo: 'openai', base: 'https://api.perplexity.ai', requiereClave: true, modelos: ['sonar-pro', 'sonar', 'sonar-reasoning'], modeloDefecto: 'sonar', claveUrl: 'https://www.perplexity.ai/settings/api', nota: 'Responde citando fuentes de la web.' },
    { id: 'ollama', nombre: 'Ollama (local)', grupo: 'Local', estilo: 'ollama', base: 'http://localhost:11434', requiereClave: false, modelos: ['qwen2.5', 'llama3.1', 'mistral', 'gemma2'], modeloDefecto: 'qwen2.5', claveUrl: '', nota: 'Modelos instalados en tu equipo.' },
    { id: 'custom', nombre: 'Otro endpoint (OpenAI compatible)', grupo: 'Avanzado', estilo: 'openai', base: '', requiereClave: true, modelos: [], modeloDefecto: '', claveUrl: '', nota: 'LM Studio, vLLM o un proxy corporativo. Escribe la URL base completa (…/v1).' }
];

export function proveedorDeLista(lista, id) {
    return (lista || PROVEEDORES_RESPALDO).find((p) => p.id === id) || null;
}
