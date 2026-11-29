/** Models de Claude que el superadmin pot triar per llegir fotos (Servidor). */
export const AI_MODELS = [
  { id: 'claude-sonnet-4-6', label: 'Claude Sonnet 4.6', price: '3 $ / 15 $ per milió de tokens' },
  { id: 'claude-sonnet-5-5', label: 'Claude Sonnet 5.5', price: '2 $ / 10 $' },
  { id: 'claude-haiku-5-5', label: 'Claude Haiku 5.5', price: '0,10 $ / 0,50 $' },
  { id: 'claude-opus-5-5', label: 'Claude Opus 5.5', price: '4 $ / 20 $' },
] as const;

export const DEFAULT_AI_MODEL = 'claude-sonnet-4-6';

export const isAiModel = (id: unknown): id is (typeof AI_MODELS)[number]['id'] =>
  AI_MODELS.some((m) => m.id === id);
