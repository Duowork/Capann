import { PREMIUM_MONTHLY_USD } from '@capann/contract'

// Premium pricing: what the API charges (@capann/contract).
export const MONTHLY_PRICE = PREMIUM_MONTHLY_USD

const usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' })

/** $3.50 / $15.00; with `{ cents: false }`, whole dollars drop the cents ($10). */
export function formatUsd(amount, { cents = true } = {}) {
  return !cents && Number.isInteger(amount) ? `$${amount}` : usd.format(amount)
}

export const MONTHLY_LABEL = formatUsd(MONTHLY_PRICE, { cents: false })
