import crypto from 'node:crypto';
import { getAppUrl } from '@/lib/oauth';

export interface ReferralEntry {
  id: string;
  referredEmail: string;
  plan: 'free' | 'pro' | 'elite';
  status: 'signed_up' | 'converted';
  monthlyCommission: number;
  monthsCredited: number;
  maxRecurringMonths: 12;
  joinedAt: string;
}

export interface PayoutRecord {
  id: string;
  method: 'PayPal' | 'Bank Transfer';
  destination: string;
  amount: number;
  status: 'paid' | 'processing';
  requestedAt: string;
}

export interface AffiliateDashboardData {
  affiliateCode: string;
  referralLink: string;
  commissionRatePct: 20;
  recurringCapMonths: 12;
  totalReferrals: number;
  convertedCount: number;
  conversionRatePct: number;
  totalEarned: number;
  availableBalance: number;
  referrals: ReferralEntry[];
  payouts: PayoutRecord[];
}

interface AffiliateAccountRecord {
  code: string;
  referrals: ReferralEntry[];
  payouts: PayoutRecord[];
  clicks: number;
}

const globalAffiliateStore = globalThis as typeof globalThis & {
  __aurumAffiliates?: Map<string, AffiliateAccountRecord>;
};

const affiliateByUser = (globalAffiliateStore.__aurumAffiliates ??= new Map());

function seedAffiliateAccount(userId: string): AffiliateAccountRecord {
  const existing = affiliateByUser.get(userId);
  if (existing) return existing;

  const shortSuffix = crypto
    .createHash('sha256')
    .update(userId)
    .digest('hex')
    .slice(0, 6)
    .toUpperCase();

  const seeded = {
    code: `AURUM-${shortSuffix}`,
    clicks: 42,
    referrals: [
      {
        id: 'ref-101',
        referredEmail: 'j.miller@deskfund.io',
        plan: 'elite' as const,
        status: 'converted' as const,
        monthlyCommission: Number((149 * 0.2).toFixed(2)),
        monthsCredited: 4,
        maxRecurringMonths: 12 as const,
        joinedAt: '2026-08-14',
      },
      {
        id: 'ref-102',
        referredEmail: 's.chen@goldquant.co',
        plan: 'pro' as const,
        status: 'converted' as const,
        monthlyCommission: Number((49 * 0.2).toFixed(2)),
        monthsCredited: 3,
        maxRecurringMonths: 12 as const,
        joinedAt: '2026-09-21',
      },
      {
        id: 'ref-103',
        referredEmail: 'l.ortega@fxdesk.net',
        plan: 'pro' as const,
        status: 'converted' as const,
        monthlyCommission: Number((49 * 0.2).toFixed(2)),
        monthsCredited: 2,
        maxRecurringMonths: 12 as const,
        joinedAt: '2026-10-12',
      },
      {
        id: 'ref-104',
        referredEmail: 'm.dubois@outlook.com',
        plan: 'free' as const,
        status: 'signed_up' as const,
        monthlyCommission: 0,
        monthsCredited: 0,
        maxRecurringMonths: 12 as const,
        joinedAt: '2026-11-28',
      },
    ],
    payouts: [
      {
        id: 'pay-901',
        method: 'PayPal' as const,
        destination: 'payouts@aurumtrader.io',
        amount: 89.4,
        status: 'paid' as const,
        requestedAt: '2026-11-01',
      },
    ],
  };

  affiliateByUser.set(userId, seeded);
  return seeded;
}

export function getAffiliateDashboard(userId: string): AffiliateDashboardData {
  const account = seedAffiliateAccount(userId);
  const totalReferrals = account.referrals.length;
  const convertedCount = account.referrals.filter(
    (r) => r.status === 'converted'
  ).length;
  const conversionRatePct =
    totalReferrals > 0
      ? Number(((convertedCount / totalReferrals) * 100).toFixed(1))
      : 0;

  const totalEarned = Number(
    account.referrals
      .reduce((sum, r) => sum + r.monthlyCommission * r.monthsCredited, 0)
      .toFixed(2)
  );
  const totalPaidOut = account.payouts.reduce((sum, p) => sum + p.amount, 0);
  const availableBalance = Math.max(
    0,
    Number((totalEarned - totalPaidOut).toFixed(2))
  );

  return {
    affiliateCode: account.code,
    referralLink: `${getAppUrl()}/?ref=${account.code}`,
    commissionRatePct: 20,
    recurringCapMonths: 12,
    totalReferrals,
    convertedCount,
    conversionRatePct,
    totalEarned,
    availableBalance,
    referrals: account.referrals,
    payouts: account.payouts,
  };
}

export function trackAffiliateReferral(input: {
  userId: string;
  referredEmail: string;
  plan: 'free' | 'pro' | 'elite';
}): AffiliateDashboardData {
  const account = seedAffiliateAccount(input.userId);
  const monthlyPrice =
    input.plan === 'elite' ? 149 : input.plan === 'pro' ? 49 : 0;
  const commission = Number((monthlyPrice * 0.2).toFixed(2));

  account.referrals.unshift({
    id: `ref-${Date.now()}`,
    referredEmail: input.referredEmail.trim().toLowerCase(),
    plan: input.plan,
    status: input.plan === 'free' ? 'signed_up' : 'converted',
    monthlyCommission: commission,
    monthsCredited: input.plan === 'free' ? 0 : 1,
    maxRecurringMonths: 12,
    joinedAt: new Date().toISOString().slice(0, 10),
  });

  return getAffiliateDashboard(input.userId);
}

export function requestAffiliatePayout(input: {
  userId: string;
  method: 'PayPal' | 'Bank Transfer';
  destination: string;
  amount: number;
}): AffiliateDashboardData {
  const dashboard = getAffiliateDashboard(input.userId);
  if (input.amount < 25) {
    throw new Error('Minimum payout threshold is $25.00.');
  }
  if (input.amount > dashboard.availableBalance) {
    throw new Error('Requested payout exceeds available commission balance.');
  }

  const account = seedAffiliateAccount(input.userId);
  account.payouts.unshift({
    id: `pay-${Date.now()}`,
    method: input.method,
    destination: input.destination.trim(),
    amount: Number(input.amount.toFixed(2)),
    status: 'processing',
    requestedAt: new Date().toISOString().slice(0, 10),
  });

  return getAffiliateDashboard(input.userId);
}
