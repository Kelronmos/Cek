export interface RegionalNodeLink {
  id: string;
  hostname: string;
  url: string;
  label: string;
  region: string;
  role: string;
  isCurrentAppHost?: boolean;
}

export const HOSTED_APP_DOMAIN: RegionalNodeLink = {
  id: 'cek-node',
  hostname: 'cek.swi-sms.si',
  url: 'https://cek.swi-sms.si',
  label: 'cek.swi-sms.si',
  region: 'CEK Alignment Host',
  role: 'Hosted CEK Alignment Monitor & SWI-V2 Node (This App)',
  isCurrentAppHost: true
};

export const REGIONAL_NODE_LINKS: RegionalNodeLink[] = [
  {
    id: 'global-core',
    hostname: 'swi-sms.si',
    url: 'https://swi-sms.si',
    label: 'swi-sms.si',
    region: 'Global Core',
    role: 'Primary SWI & Sovereign Mesh Hub'
  },
  {
    id: 'africa-regional',
    hostname: 'africa.swi-sms.si',
    url: 'https://africa.swi-sms.si',
    label: 'africa.swi-sms.si',
    region: 'Africa Continental',
    role: 'Africa Regional Mesh & Alignment Node'
  },
  {
    id: 'botswana-national',
    hostname: 'bw.swi-sms.si',
    url: 'https://bw.swi-sms.si',
    label: 'bw.swi-sms.si',
    region: 'Botswana (BW)',
    role: 'Botswana National SWI Gateway'
  }
];

export const ALL_SWI_SMS_NODES: RegionalNodeLink[] = [
  HOSTED_APP_DOMAIN,
  ...REGIONAL_NODE_LINKS
];
