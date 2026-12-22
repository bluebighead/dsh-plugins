/**
 * DeepSeek 官方按量计费价目（人民币 / 每百万 tokens）与高峰时段判定。
 *
 * 价目来源：https://api-docs.deepseek.com/zh-cn/quick_start/pricing/
 * 核对日期：2026-12-22。官方价格和活动可能调整；调整后只需更新本文件。
 *
 * 口径：
 * - 高峰时段为北京时间周一至周五（不含法定节假日）09:00–12:00、14:00–18:00；
 *   其余时间、周末和法定节假日全天为空闲时段，空闲价为高峰价的一半。
 * - 本插件把 DeepSeek 适配器报告的缓存未命中输入（inputTokens）和缓存写
 *   （cacheWriteTokens，若上报）按“缓存未命中输入”计价；缓存读按“缓存命中”计价。
 */

export const PRICE_AS_OF = '2026-12-22';
export const PRICE_SOURCE_URL = 'https://api-docs.deepseek.com/zh-cn/quick_start/pricing/';

/** 这些官方适配器路由的计费主体是 DeepSeek 开放平台；其他供应商不套用此价目。 */
export const DEEPSEEK_PROVIDERS = Object.freeze(['deepseek-account', 'deepseek-official']);

/** 模型名 → 费率。费率单位：人民币元 / 每百万 tokens。 */
export const DEEPSEEK_RATES = Object.freeze({
  'deepseek-flash': Object.freeze({
    peak: Object.freeze({ cacheMiss: 2, cacheHit: 0.04, output: 8 }),
    offPeak: Object.freeze({ cacheMiss: 1, cacheHit: 0.02, output: 4 }),
  }),
  'deepseek-v4-pro': Object.freeze({
    peak: Object.freeze({ cacheMiss: 9, cacheHit: 0.30, output: 27 }),
    offPeak: Object.freeze({ cacheMiss: 4.5, cacheHit: 0.15, output: 13.5 }),
  }),
});

/** 官方文档明确按 Flash 价格计费的旧模型别名。 */
export const MODEL_ALIASES = Object.freeze({
  'deepseek-v4-flash': 'deepseek-flash',
  'deepseek-v4-flash-vision-exp': 'deepseek-flash',
});

/**
 * 2026 年国务院办公厅公布的法定节假日（北京时间日期）。
 * 含调休放假的完整区间；落在周末的日期本就属于空闲时段，列出便于核对。
 * 2027 年安排公布后，在此追加日期即可。
 */
export const CN_STATUTORY_HOLIDAYS = Object.freeze([
  // 元旦 1 月 1 日至 3 日
  '2026-01-01', '2026-01-02', '2026-01-03',
  // 春节 2 月 15 日至 23 日
  '2026-02-15', '2026-02-16', '2026-02-17', '2026-02-18', '2026-02-19',
  '2026-02-20', '2026-02-21', '2026-02-22', '2026-02-23',
  // 清明节 4 月 4 日至 6 日
  '2026-04-04', '2026-04-05', '2026-04-06',
  // 劳动节 5 月 1 日至 5 日
  '2026-05-01', '2026-05-02', '2026-05-03', '2026-05-04', '2026-05-05',
  // 端午节 6 月 19 日至 21 日
  '2026-06-19', '2026-06-20', '2026-06-21',
  // 中秋节 9 月 25 日至 27 日
  '2026-09-25', '2026-09-26', '2026-09-27',
  // 国庆节 10 月 1 日至 7 日
  '2026-10-01', '2026-10-02', '2026-10-03', '2026-10-04', '2026-10-05',
  '2026-10-06', '2026-10-07',
]);

const HOLIDAY_SET = new Set(CN_STATUTORY_HOLIDAYS);
const BEIJING_OFFSET_MS = 8 * 60 * 60 * 1000;
const MINUTE = 60 * 1000;

/**
 * 计算某个北京时间的 `YYYY-MM-DD` 字符串。使用固定 UTC+8（中国不实行夏令时）。
 * @param {number} timestamp Unix 毫秒时间戳。
 * @returns {string}
 */
export function beijingDate(timestamp) {
  return new Date(timestamp + BEIJING_OFFSET_MS).toISOString().slice(0, 10);
}

/**
 * 判断请求发起时刻是否属于 DeepSeek 高峰时段。
 * @param {number} timestamp 请求发起时刻（Unix 毫秒）；本插件取 `step/start` 的时刻。
 * @param {{ holidays?: ReadonlySet<string> | readonly string[] }} [options]
 * @returns {boolean}
 */
export function isPeakTime(timestamp, options = {}) {
  if (!Number.isFinite(timestamp)) return false;
  const holidays = options.holidays === undefined
    ? HOLIDAY_SET
    : options.holidays instanceof Set ? options.holidays : new Set(options.holidays);
  const beijing = new Date(timestamp + BEIJING_OFFSET_MS);
  const weekday = beijing.getUTCDay();
  // 周六、周日全天空闲。调休上班的周末仍按周末计价。
  if (weekday === 0 || weekday === 6) return false;
  const date = beijing.toISOString().slice(0, 10);
  if (holidays.has(date)) return false;
  const minuteOfDay = beijing.getUTCHours() * 60 + beijing.getUTCMinutes();
  return (minuteOfDay >= 9 * 60 && minuteOfDay < 12 * 60)
    || (minuteOfDay >= 14 * 60 && minuteOfDay < 18 * 60);
}

/**
 * 查询某路由和模型的公开费率。
 * @param {string} provider DSH 的 provider 路由。
 * @param {string} model 模型 id。
 * @returns {{ peak: {cacheMiss:number,cacheHit:number,output:number}, offPeak: {cacheMiss:number,cacheHit:number,output:number} } | null}
 *   `null` 表示不适用本价目，不能当作免费。
 */
export function resolveRates(provider, model) {
  if (!DEEPSEEK_PROVIDERS.includes(provider) || typeof model !== 'string') return null;
  const canonical = MODEL_ALIASES[model] ?? model;
  return DEEPSEEK_RATES[canonical] ?? null;
}

/**
 * 用给定费率和单个计费桶的 tokens 计算人民币元。
 * @param {{input:number,cacheRead:number,cacheWrite:number,output:number}} bucket
 * @param {{cacheMiss:number,cacheHit:number,output:number}} rate
 * @returns {number}
 */
export function bucketCostYuan(bucket, rate) {
  return (
    (bucket.input + bucket.cacheWrite) * rate.cacheMiss
    + bucket.cacheRead * rate.cacheHit
    + bucket.output * rate.output
  ) / 1_000_000;
}

export { MINUTE as MINUTE_MS };
