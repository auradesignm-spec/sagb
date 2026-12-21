import type { Department } from '../types/sagb';

export const SEED_HERO_IMAGE = '/src/assets/images/sagb_auth_hero_1797860795241.jpg';

/**
 * Core structural definitions for the three agency departments in SAGB.
 * Created in Firestore automatically the first time the Admin signs in.
 */
export const INITIAL_DEPARTMENTS: Department[] = [
  {
    id: 'management',
    slug: 'management',
    name: 'قسم الإدارة',
    shortName: 'الإدارة',
    description: 'العمليات التنفيذية، التعميمات الرسمية، سجل التدقيق، ومتابعة أداء الفرق.',
    headIds: [],
    updatedAt: new Date().toISOString(),
  },
  {
    id: 'planning',
    slug: 'planning',
    name: 'قسم التخطيط',
    shortName: 'التخطيط',
    description: 'إدارة الجداول الزمنية، توزيع المهام، وتتبع مراحل تنفيذ الحملات الإبداعية.',
    headIds: [],
    updatedAt: new Date().toISOString(),
  },
  {
    id: 'ideas',
    slug: 'ideas',
    name: 'قسم الأفكار',
    shortName: 'الأفكار',
    description: 'استقبال الأفكار الإبداعية، مراجعتها واعتمادها، وتصدير تقارير PDF مجمعة.',
    headIds: [],
    updatedAt: new Date().toISOString(),
  },
];
