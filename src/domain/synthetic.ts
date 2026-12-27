import type { AreaConfig, HaidaiConfigState, Operator } from '../types';
import { DEFAULT_CYCLE_BASE_DATE } from './cycle';

/**
 * 100% synthetic factory dataset (fictitious codes only — zero real names).
 * Used ONLY in public unit tests / CI and empty-state previews.
 */
export const SYNTHETIC_AREAS: AreaConfig[] = [
  { code: 'MAISENA', description: 'Secagem (acoplada)', machines: '-', usualOperators: '1', weight: 3, isHsr8: false, allowedForRestricted4m2p: false, slotsPerDay: 1, isFavorable: false, isHeavy: false, isLineSlot: true },
  { code: 'A1', description: 'Área 1', machines: '6', usualOperators: '1', weight: 5, isHsr8: false, allowedForRestricted4m2p: false, slotsPerDay: 1, isFavorable: false, isHeavy: true, isLineSlot: true },
  { code: 'A2', description: 'Área 2', machines: '6', usualOperators: '1', weight: 5, isHsr8: false, allowedForRestricted4m2p: false, slotsPerDay: 1, isFavorable: false, isHeavy: true, isLineSlot: true },
  { code: 'A3', description: 'Área 3', machines: '6', usualOperators: '1', weight: 5, isHsr8: false, allowedForRestricted4m2p: false, slotsPerDay: 1, isFavorable: false, isHeavy: true, isLineSlot: true },
  { code: 'A4', description: 'Área 4', machines: '4', usualOperators: '1', weight: 3, isHsr8: false, allowedForRestricted4m2p: true, slotsPerDay: 1, isFavorable: true, isHeavy: false, isLineSlot: true },
  { code: 'A5', description: 'Área 5', machines: '6', usualOperators: '2', weight: 3.5, isHsr8: false, allowedForRestricted4m2p: true, slotsPerDay: 2, isFavorable: false, isHeavy: false, isLineSlot: true },
  { code: 'A6', description: 'Área 6', machines: '6', usualOperators: '1-2', weight: 4.5, isHsr8: false, allowedForRestricted4m2p: true, slotsPerDay: 2, isFavorable: false, isHeavy: true, isLineSlot: true },
  { code: 'A9', description: 'Área 9', machines: '6', usualOperators: '2', weight: 3.5, isHsr8: false, allowedForRestricted4m2p: true, slotsPerDay: 2, isFavorable: false, isHeavy: false, isLineSlot: true },
  { code: 'A10', description: 'Área 10', machines: '6', usualOperators: '2', weight: 3.5, isHsr8: false, allowedForRestricted4m2p: true, slotsPerDay: 2, isFavorable: false, isHeavy: false, isLineSlot: true },
  { code: 'A11', description: 'Área 11', machines: '4', usualOperators: '1', weight: 3, isHsr8: false, allowedForRestricted4m2p: true, slotsPerDay: 1, isFavorable: true, isHeavy: false, isLineSlot: true },
  { code: 'A12', description: 'Área 12', machines: '4', usualOperators: '1', weight: 3, isHsr8: false, allowedForRestricted4m2p: true, slotsPerDay: 1, isFavorable: true, isHeavy: false, isLineSlot: true },
  { code: 'A13', description: 'Área 13', machines: '6', usualOperators: '1', weight: 5, isHsr8: false, allowedForRestricted4m2p: false, slotsPerDay: 1, isFavorable: false, isHeavy: true, isLineSlot: true },
  { code: 'A14', description: 'Área 14', machines: '6', usualOperators: '1', weight: 5, isHsr8: false, allowedForRestricted4m2p: false, slotsPerDay: 1, isFavorable: false, isHeavy: true, isLineSlot: true },
  { code: 'A16-1', description: 'HSR8 16-1', machines: '2', usualOperators: '1', weight: 2.5, isHsr8: true, allowedForRestricted4m2p: false, slotsPerDay: 1, isFavorable: false, isHeavy: false, isLineSlot: true },
  { code: 'A16-2', description: 'HSR8 16-2', machines: '2', usualOperators: '1', weight: 2.5, isHsr8: true, allowedForRestricted4m2p: false, slotsPerDay: 1, isFavorable: false, isHeavy: false, isLineSlot: true },
  { code: 'A17-1', description: 'HSR8 17-1', machines: '1', usualOperators: '1', weight: 1.5, isHsr8: true, allowedForRestricted4m2p: false, slotsPerDay: 1, isFavorable: true, isHeavy: false, isLineSlot: true },
  { code: 'A17-2', description: 'HSR8 17-2', machines: '1', usualOperators: '1', weight: 1.5, isHsr8: true, allowedForRestricted4m2p: false, slotsPerDay: 1, isFavorable: true, isHeavy: false, isLineSlot: true },
  { code: 'A18-1', description: 'HSR8 18-1', machines: '1', usualOperators: '1', weight: 1.5, isHsr8: true, allowedForRestricted4m2p: false, slotsPerDay: 1, isFavorable: true, isHeavy: false, isLineSlot: true },
  { code: 'A18-2', description: 'HSR8 18-2', machines: '1', usualOperators: '1', weight: 1.5, isHsr8: true, allowedForRestricted4m2p: false, slotsPerDay: 1, isFavorable: true, isHeavy: false, isLineSlot: true },
  { code: 'CORINGA', description: 'Reserva do dia', machines: '-', usualOperators: 'flex', weight: 2.5, isHsr8: false, allowedForRestricted4m2p: false, slotsPerDay: 0, isFavorable: false, isHeavy: false, isLineSlot: false },
  { code: 'FALTA', description: 'Ausência registrada', machines: '-', usualOperators: '-', weight: 0, isHsr8: false, allowedForRestricted4m2p: false, slotsPerDay: 0, isFavorable: false, isHeavy: false, isLineSlot: false },
  { code: 'A7', description: '100over (apoio/treino)', machines: '2', usualOperators: '0', weight: 4.5, isHsr8: false, allowedForRestricted4m2p: false, slotsPerDay: 0, isFavorable: false, isHeavy: false, isLineSlot: false },
];

export function createSyntheticConfig(): HaidaiConfigState {
  const mk = (
    id: string,
    group: Operator['group'],
    name: string,
    overrides: Partial<Operator> = {},
  ): Operator => ({
    id,
    group,
    name,
    roleLabel: 'Operador',
    roleType: 'OPERATOR',
    canHsr8: true,
    canMaisena: false,
    only4m2p: false,
    onlyHsr8AndMaisena: false,
    canCoringa: true,
    isTrainee: false,
    active: true,
    ...overrides,
  });

  const operators: Operator[] = [
    // Group A (12)
    mk('op-a-01', 'A', 'Operador A01', { roleLabel: 'Maisena fixa', canHsr8: false, canMaisena: true, canCoringa: false }),
    mk('op-a-02', 'A', 'Operador A02', { canHsr8: false }),
    mk('op-a-03', 'A', 'Operador A03'),
    mk('op-a-04', 'A', 'Operador A04', { canHsr8: false }),
    mk('op-a-05', 'A', 'Operador A05', { canHsr8: false, canCoringa: false }),
    mk('op-a-06', 'A', 'Operador A06'),
    mk('op-a-07', 'A', 'Operador A07'),
    mk('op-a-08', 'A', 'Operador A08', { canCoringa: false }),
    mk('op-a-09', 'A', 'Operador A09'),
    mk('op-a-10', 'A', 'Operador A10'),
    mk('op-a-11', 'A', 'Operador A11'),
    mk('op-a-12', 'A', 'Operador A12', { canHsr8: false, canCoringa: false }),
    mk('kl-a', 'KL-A', 'KL Alpha', { roleLabel: 'KL Grupo A', roleType: 'KL', canCoringa: false }),

    // Group B (13)
    mk('op-b-01', 'B', 'Operador B01', { roleLabel: 'Somente HSR8', onlyHsr8AndMaisena: true, canCoringa: false }),
    mk('op-b-02', 'B', 'Operador B02', { canHsr8: false }),
    mk('op-b-03', 'B', 'Operador B03', { canHsr8: false }),
    mk('op-b-04', 'B', 'Operador B04', { canHsr8: false, canCoringa: false }),
    mk('op-b-05', 'B', 'Operador B05', { canHsr8: false }),
    mk('op-b-06', 'B', 'Operador B06'),
    mk('op-b-07', 'B', 'Operador B07'),
    mk('op-b-08', 'B', 'Operador B08'),
    mk('op-b-09', 'B', 'Operador B09'),
    mk('op-b-10', 'B', 'Operador B10'),
    mk('op-b-11', 'B', 'Operador B11', { canCoringa: false }),
    mk('op-b-12', 'B', 'Operador B12'),
    mk('op-b-13', 'B', 'Operador B13'),

    // Group C (12 = 11 regular + 1 trainee)
    mk('op-c-01', 'C', 'Operador C01', { roleLabel: 'HSR8 + Maisena', canMaisena: true, onlyHsr8AndMaisena: true, canCoringa: false }),
    mk('op-c-02', 'C', 'Operador C02', { canCoringa: false }),
    mk('op-c-03', 'C', 'Operador C03', { canCoringa: false }),
    mk('op-c-04', 'C', 'Operador C04', { canHsr8: false, only4m2p: true, canCoringa: false }),
    mk('op-c-05', 'C', 'Operador C05', { canHsr8: false }),
    mk('op-c-06', 'C', 'Operador C06', { roleLabel: 'Instrutor', allowedAreas: ['A5', 'A6', 'A9', 'A10'], canCoringa: false }),
    mk('op-c-07', 'C', 'Treinando C07', { roleLabel: 'Em treinamento', canHsr8: false, canCoringa: false, isTrainee: true, mirrorOfId: 'op-c-06', mirrorSuffix: '#' }),
    mk('op-c-08', 'C', 'Operador C08'),
    mk('op-c-09', 'C', 'Operador C09'),
    mk('op-c-10', 'C', 'Operador C10'),
    mk('op-c-11', 'C', 'Operador C11', { canCoringa: false }),
    mk('op-c-12', 'C', 'Operador C12'),
    mk('kl-c', 'KL-C', 'KL Gamma', { roleLabel: 'KL Grupo C', roleType: 'KL', canCoringa: false }),

    // Fixed SHAIN
    mk('sh-1', 'SHAIN', 'SHAIN 1', { roleLabel: 'Fixo A8', roleType: 'SHAIN', fixedArea: 'A8', canCoringa: false }),
    mk('sh-2', 'SHAIN', 'SHAIN 2', { roleLabel: 'Fixo A7', roleType: 'SHAIN', fixedArea: 'A7', canCoringa: false }),
  ];

  return {
    operators,
    areas: SYNTHETIC_AREAS,
    reductions: [
      { id: 'red-1', order: 1, areaCode: 'A17-2', description: 'A17-1 e A17-2 rodam juntas com 1 operador', available: true },
      { id: 'red-2', order: 2, areaCode: 'A18-2', description: 'A18-1 e A18-2 rodam juntas com 1 operador', available: true },
      { id: 'red-3', order: 3, areaCode: 'A6', description: 'A6 passa de 2 para 1 operador', available: true },
      { id: 'red-4', order: 4, areaCode: 'A10', description: 'A10 passa de 2 para 1 operador', available: true },
      { id: 'red-5', order: 5, areaCode: 'A9', description: 'A9 passa de 2 para 1 operador', available: true },
      { id: 'red-6', order: 6, areaCode: 'A5', description: 'A5 passa de 2 para 1 operador', available: true },
    ],
    emergencySteps: [
      '1. Avise o gerente/encarregado imediatamente.',
      '2. Acione os KLs presentes para cobrir posição na linha.',
      '3. Chame operadores do grupo de folga (hora extra voluntária).',
      '4. Aplique todas as reduções antes de mexer nas áreas pesadas.',
      '5. Respeite as regras de proteção (máx. 1 troca/dia, sem pesada consecutiva).',
      '6. Se ainda faltar gente, priorize áreas de 6 máquinas.',
      '7. Registre FALTA, substituto e confira o Balanço.',
    ],
    thresholds: {
      loadTolerance: 0.4,
      favorToleranceDays: 1,
    },
    lineTarget: 23,
    rules: {
      mirrorTraining: [
        {
          traineeName: 'Treinando C07',
          instructorName: 'Operador C06',
          suffix: '#',
          priorMonthDays: 5,
          currentMonthDays: 20,
          totalTargetDays: 30,
        },
      ],
      operatorAreaRestrictions: [
        {
          operatorName: 'Operador C06',
          allowedAreas: ['A5', 'A6', 'A9', 'A10'],
          reason: 'Instrutor em áreas de 2 pessoas',
        },
      ],
      maisena: {
        primaryName: 'Operador A01',
        backupName: 'Operador C01',
      },
      hsr8Only: [
        { operatorName: 'Operador B01', allowMaisena: false },
        { operatorName: 'Operador C01', allowMaisena: true },
      ],
      a7Weight: 4.5,
      kls: { A: 'KL Alpha', C: 'KL Gamma' },
    },
    absences: [],
    activeShift: 'DAY',
    cycleBaseDate: DEFAULT_CYCLE_BASE_DATE,
  };
}
