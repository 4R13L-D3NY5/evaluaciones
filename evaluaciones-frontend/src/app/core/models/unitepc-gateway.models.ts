/**
 * Modelo de datos del Gateway UNITEPC (SEA / SISA)
 * @author Ariel Camara / XpertiFlow
 */

export interface TokenResponse {
  access_token: string;
  expires_in: number;
  refresh_expires_in: number;
  token_type: string;
  scope: string;
}

export interface BranchOffice {
  branchOfficeId: string;
  code: string;
  name: string;
}

export interface Career {
  careerId: string;
  careerCode: string;
  careerName: string;
}

export interface Course {
  syllabusCourseId: string;
  courseCode: string;
  courseName: string;
  planCurricular?: string | null;
  credits: number;
  theoryHours: number;
  practiceHours: number;
  semester: number;
}

export interface ScheduleItem {
  day: string;
  startTime: string;
  endTime: string;
  classroom: string;
  campus: string;
}

export interface GroupItem {
  groupId: string;
  code: string;
  classType: string;
  syllabusCourseId: string;
  careerId: string;
  branchOfficeId: string;
  term: string;
  teacherName: string | null;
  teacherFullName?: string | null;
  teacherIdentityNumber: string | null;
  groupLinkId: string | null;
  schedules: ScheduleItem[];
  rotations: any | null;
}

export interface Campus {
  campusId?: string;
  name: string;
  branchOfficeId?: string;
  code?: string;
}

export interface TimeFrame {
  timeFrameId?: string;
  name: string;
  code: string;
  isActive?: boolean;
}

export interface FinancialAuthorization {
  studentCode: string;
  studentName: string;
  validFrom?: string;
  validTo?: string;
  reason?: string;
  reasonDescription?: string;
  approved?: boolean;
}

export interface GroupStudentItem {
  studentCode: string;
  fullName: string;
  courseState: string;
  groupId: string;
  syllabusCourseId: string;
  paidInstallments?: number;
  totalInstallments?: number;
  financialAuthorization?: FinancialAuthorization | null;
  secondInstance?: boolean | null;
}

export function tieneAutorizacionFinancieraVigente(
  est: Pick<GroupStudentItem, 'financialAuthorization'>,
  fechaReferenciaIso?: string
): boolean {
  const auth = est?.financialAuthorization;
  if (!auth || auth.approved !== true) return false;
  const ref = (fechaReferenciaIso && fechaReferenciaIso.trim().length >= 10)
    ? fechaReferenciaIso.trim().slice(0, 10)
    : new Date().toISOString().slice(0, 10);
  const desde = auth.validFrom ? auth.validFrom.trim().slice(0, 10) : '';
  const hasta = auth.validTo ? auth.validTo.trim().slice(0, 10) : '';
  if (desde && ref < desde) return false;
  if (hasta && ref > hasta) return false;
  return true;
}

export function estaEstudianteHabilitadoPorFinanzas(
  est: Pick<GroupStudentItem, 'paidInstallments' | 'financialAuthorization'>,
  cuotaRequerida: number,
  fechaReferenciaIso?: string
): boolean {
  const paid = est?.paidInstallments ?? 0;
  if (cuotaRequerida <= 0 || paid >= cuotaRequerida) return true;
  return tieneAutorizacionFinancieraVigente(est, fechaReferenciaIso);
}
