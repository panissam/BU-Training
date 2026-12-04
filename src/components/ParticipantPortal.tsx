import React, { useState, useEffect, useRef } from 'react';
import { 
  collection, query, where, getDocs, doc, setDoc, updateDoc, deleteDoc,
  onSnapshot, serverTimestamp, getDoc, increment 
} from 'firebase/firestore';
import { 
  Calendar, MapPin, User, Users, CheckCircle2, AlertCircle, Clock, 
  ArrowRight, Send, Search, BookOpen, LogOut, Award,
  Mail, Check, ExternalLink, Lock, Maximize2, X,
  AlertTriangle, XCircle, Edit
} from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../firebase';
import { Course, Registration, CampaignLog, Personnel } from '../types';
import { matchPosition } from './AdminPortal';
import { sendGasWebhook } from '../services/webhookService';
import {
  validatePreAnswer,
  normalizePreAnswerText,
  validateDeclineReason,
  DECLINE_REASON_MIN_LENGTH,
} from '../utils/preAnswerValidation';
import { isAttendingRegistration } from '../utils/csv';
import { formatThaiDateRange } from '../utils/dateFormat';
import { formatNoBreakHyphens, splitCourseTitleSegments } from '../utils/textFormat';

const DEFAULT_REGISTER_SUBJECT = "ยืนยันการลงทะเบียนอบรม";

const DEFAULT_REGISTER_HTML = `<div style='font-family: "Sarabun", sans-serif, Tahoma; padding: 25px; border: 1px solid #e2e8f0; border-radius: 12px; max-width: 600px; margin: auto; background-color: #ffffff; box-shadow: 0 4px 6px -1px rgba(0, 0, 0, 0.05);'>
  <div style='text-align: center; margin-bottom: 20px;'>
    <span style='font-size: 40px;'>🎉</span>
    <h2 style='color: #ea580c; margin: 10px 0 0 0; font-weight: 800;'>ยืนยันการลงทะเบียนอบรมสำเร็จ</h2>
    <p style='color: #64748b; font-size: 13px;'>สำนักมาตรฐานคุณภาพการศึกษา มหาวิทยาลัยกรุงเทพ</p>
  </div>
  <hr style='border: none; border-top: 1px solid #f1f5f9; margin-bottom: 20px;' />
  
  <p style='font-size: 15px; color: #334155;'>เรียน คุณ <strong>{learner_name}</strong></p>
  <p style='font-size: 14px; color: #475569; line-height: 1.6;'>ระบบได้ดำเนินการสำรองที่นั่งสำหรับเข้าการอบรมของท่านเป็นที่เรียบร้อยแล้ว โดยมีรายละเอียดกิจกรรมดังต่อไปนี้</p>
  
  <div style='background-color: #fff7ed; border-left: 4px solid #ea580c; padding: 15px; border-radius: 8px; margin: 20px 0;'>
    <table style='width: 100%; border-collapse: collapse; font-size: 13px; color: #475569;'>
      <tr><td style='padding: 6px 0; width: 110px;'><strong>📌 หลักสูตร:</strong></td><td><strong style='color: #ea580c; font-size: 14px;'>{course_title}</strong></td></tr>
      <tr><td style='padding: 6px 0;'><strong>📅 วันที่จัดงาน:</strong></td><td>{course_date}</td></tr>
      <tr><td style='padding: 6px 0;'><strong>⏰ เวลาจัดอบรม:</strong></td><td>{course_time} น.</td></tr>
      <tr><td style='padding: 6px 0;'><strong>📍 สถานที่อบรม:</strong></td><td>{course_location}</td></tr>
    </table>
  </div>
  
  <p style='font-size: 13px; color: #475569; line-height: 1.6; background-color: #f8fafc; padding: 12px; border-radius: 8px; border: 1px solid #f1f5f9;'>
    💡 <strong>ข้อแนะนำการบันทึกปฏิทิน:</strong> ระบบได้จัดส่งคำเชิญนัดหมายเข้าสู่ Google Calendar (@bu.ac.th) ของคุณเรียบร้อยแล้ว กรุณากดปุ่ม <strong>"ตอบรับ / เข้าร่วม (Yes/Accept)"</strong> ในคำเชิญปฏิทินที่ถูกแนบไปกับกล่องจดหมายเพื่อบันทึกกิจกรรมและตั้งระบบแจ้งเตือนล่วงหน้าโดยอัตโนมัติ
  </p>
  
  <p style='font-size: 13px; color: #64748b; text-align: center; margin-top: 20px;'>
    หากมีข้อสงสัยหรือต้องการสอบถามเพิ่มเติม สามารถติดต่อสำนักมาตรฐานคุณภาพการศึกษาได้ที่เบอร์ภายใน หรือช่องทางหลักของสำนักฯ
  </p>
  
  <hr style='border: none; border-top: 1px solid #f1f5f9; margin: 25px 0;'/>
  <div style='text-align: center;'>
    <p style='font-size: 11px; color: #94a3b8; margin: 0;'>อีเมลนี้เป็นการแจ้งเตือนอัตโนมัติจากระบบพัฒนาบุคลากร มหาวิทยาลัยกรุงเทพ</p>
    <p style='font-size: 10px; color: #cbd5e1; margin-top: 4px;'>BU Training Management & Personnel Service Solutions</p>
  </div>
</div>`;

const DEFAULT_CHECKIN_SUBJECT = "💜 เช็คอินเข้าเรียนสำเร็จเรียบร้อย: {course_title}";

const DEFAULT_CHECKIN_HTML = `<div style='font-family: "Sarabun", sans-serif, Tahoma; padding: 25px; border: 1px solid #e2e8f0; border-radius: 12px; max-width: 600px; margin: auto; background-color: #ffffff; box-shadow: 0 4px 6px -1px rgba(0, 0, 0, 0.05);'>
  <div style='text-align: center; margin-bottom: 20px;'>
    <span style='font-size: 40px;'>✅</span>
    <h2 style='color: #7c3aed; margin: 10px 0 0 0; font-weight: 800;'>สแกนเช็คอินเข้าชั้นเรียนสำเร็จ</h2>
    <p style='color: #64748b; font-size: 13px;'>สำนักมาตรฐานคุณภาพการศึกษา มหาวิทยาลัยกรุงเทพ</p>
  </div>
  <hr style='border: none; border-top: 1px solid #f1f5f9; margin-bottom: 20px;' />
  <p style='font-size: 15px; color: #334155;'>สวัสดีคุณ <strong>{learner_name}</strong>,</p>
  <p style='font-size: 14px; color: #475569; line-height: 1.6;'>ระบบได้รับการเช็คอินและสแกนยืนยันการเข้าร่วมงานสัมมนาอบรมของคุณเป็นที่เรียบร้อย ข้อมูลการประเมินเวลามีดังนี้:</p>
  
  <div style='background-color: #f5f3ff; border-left: 4px solid #7c3aed; padding: 15px; border-radius: 8px; margin: 20px 0;'>
    <table style='width: 100%; border-collapse: collapse; font-size: 13px; color: #475569;'>
      <tr><td style='padding: 6px 0; width: 110px;'><strong>💜 หลักสูตร:</strong></td><td><strong style='color: #7c3aed; font-size: 14px;'>{course_title}</strong></td></tr>
      <tr><td style='padding: 6px 0;'><strong>📅 วันที่และเวลา:</strong></td><td>{course_date} ({course_time} น.)</td></tr>
      <tr><td style='padding: 6px 0;'><strong>📍 สถานที่จัดงาน:</strong></td><td>{course_location}</td></tr>
    </table>
  </div>
  
  <p style='font-size: 13px; color: #b91c1c; line-height: 1.6; background-color: #fef2f2; padding: 12px; border-radius: 8px; border: 1px solid #fee2e2; font-weight: bold;'>
    ⚠️ ขั้นตอนถัดไป: โปรดล็อกอินเข้าสู่เว็บไซต์ระบบเพื่อตอบแบบประเมินความพึงพอใจโครงการสัมมนานี้ เพื่อรับสิทธิ์จัดพิมพ์วุฒิบัตรสะสมชั่วโมงและเป็นหลักฐานชั่วโมงงานถัดไปค่ะ
  </p>
  
  <hr style='border: none; border-top: 1px solid #f1f5f9; margin: 25px 0;'/>
  <div style='text-align: center;'>
    <p style='font-size: 11px; color: #94a3b8; margin: 0;'>อีเมลนี้เป็นการแจ้งเตือนแบบอัตโนมัติจากระบบพัฒนาบุคลากร มหาวิทยาลัยกรุงเทพ</p>
    <p style='font-size: 10px; color: #cbd5e1; margin-top: 4px;'>BU Training Management & Personnel Service Solutions</p>
  </div>
</div>`;

interface ParticipantPortalProps {
  userEmail: string;
  userName: string;
  isAdmin?: boolean;
  onLogout: () => void;
  // Triggered if URL contained a courseId to check-in
  initialCheckInCourseId: string | null;
  clearInitialCheckIn: () => void;
  initialFeedbackCourseId?: string | null;
  clearInitialFeedback?: () => void;
  gasUrl: string;
}

export default function ParticipantPortal({ 
  userEmail, 
  userName, 
  isAdmin = false,
  onLogout,
  initialCheckInCourseId,
  clearInitialCheckIn,
  initialFeedbackCourseId,
  clearInitialFeedback,
  gasUrl
}: ParticipantPortalProps) {
  const cleanUserEmail = userEmail.trim().toLowerCase();
  const [courses, setCourses] = useState<Course[]>([]);
  const [registrations, setRegistrations] = useState<Registration[]>([]);
  const [activeTab, setActiveTab] = useState<'catalog' | 'registrations'>('catalog');
  const [selectedPosterModal, setSelectedPosterModal] = useState<{ url: string; title: string } | null>(null);

  // Load custom templates state
  const [emailTemplates, setEmailTemplates] = useState({
    registerSubject: DEFAULT_REGISTER_SUBJECT,
    registerHtml: DEFAULT_REGISTER_HTML,
    checkinSubject: DEFAULT_CHECKIN_SUBJECT,
    checkinHtml: DEFAULT_CHECKIN_HTML,
  });
  const [selectedCourse, setSelectedCourse] = useState<Course | null>(null);
  const [loading, setLoading] = useState(true);
  const validRegistrations = loading 
    ? registrations 
    : registrations.filter(reg => courses.some(c => c.id === reg.courseId));
  const attendingRegistrations = validRegistrations.filter(reg => isAttendingRegistration(reg));
  const declinedRegistrations = validRegistrations.filter(reg => !isAttendingRegistration(reg));
  const [submitting, setSubmitting] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [catalogFilter, setCatalogFilter] = useState<'all' | 'open' | 'registered'>('all');
  const [searchQueryRegs, setSearchQueryRegs] = useState('');
  const [showCertCourse, setShowCertCourse] = useState<Course | null>(null);
  const [brokenPosterIds, setBrokenPosterIds] = useState<Record<string, boolean>>({});
  const [cancelTarget, setCancelTarget] = useState<{ course: Course; registration: Registration } | null>(null);
  const [preRegModalCourse, setPreRegModalCourse] = useState<Course | null>(null);
  const [preAnswers, setPreAnswers] = useState<Record<string, string>>({});
  const [preAnswerTouched, setPreAnswerTouched] = useState<Record<string, boolean>>({});
  const preRegInputRefs = useRef<Record<string, HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement | null>>({});
  const [declineModalCourse, setDeclineModalCourse] = useState<Course | null>(null);
  const [declineForm, setDeclineForm] = useState<{
    personnelId: string;
    name: string;
    email: string;
    department: string;
    reason: string;
  }>({
    personnelId: '',
    name: '',
    email: '',
    department: '',
    reason: '',
  });
  const [declineReasonTouched, setDeclineReasonTouched] = useState(false);
  const [portalToast, setPortalToast] = useState<{ type: 'success' | 'warning' | 'error'; message: string } | null>(null);

  useEffect(() => {
    if (!portalToast) return;
    const timer = setTimeout(() => {
      setPortalToast(null);
    }, 6000);
    return () => clearTimeout(timer);
  }, [portalToast]);

  // Email preview states
  const [previewRegId, setPreviewRegId] = useState<string | null>(null);
  const [resendingEmail, setResendingEmail] = useState(false);
  const [resendSuccess, setResendSuccess] = useState(false);
  const [resendError, setResendError] = useState<string | null>(null);

  // Current user personnel state & profile management
  const [personnelId, setPersonnelId] = useState('');
  const [profileName, setProfileName] = useState(userName);
  const [department, setDepartment] = useState(cleanUserEmail === 'panisara.l@bu.ac.th' ? 'สำนักมาตรฐานคุณภาพการศึกษา' : 'ฝ่ายทั่วไป');
  const [position, setPosition] = useState(cleanUserEmail === 'panisara.l@bu.ac.th' ? 'ผู้บริหารระบบ สำนักมาตรฐานคุณภาพการศึกษา' : '');
  const [curriculum, setCurriculum] = useState('-');
  const [academicDepartment, setAcademicDepartment] = useState('-');
  const [phone, setPhone] = useState('-');
  const [hasDbProfile, setHasDbProfile] = useState(false);

  const [campaignLogs, setCampaignLogs] = useState<CampaignLog[]>([]);

  // Check if user is invited to a course
  const isUserInvitedToCourse = (courseId: string, email: string): boolean => {
    if (!courseId || !email) return false;

    // If the URL has a courseId param matching this course, they received the email link, so they are invited!
    const params = new URLSearchParams(window.location.search);
    const urlCourseId = params.get('courseId') || params.get('courseid');
    if (urlCourseId && urlCourseId.trim().toUpperCase() === courseId.trim().toUpperCase()) {
      return true;
    }

    const cleanCourseId = courseId.trim().toUpperCase();
    const courseLogs = campaignLogs.filter(log => log.courseId && log.courseId.trim().toUpperCase() === cleanCourseId);
    if (courseLogs.length === 0) return false;

    const lowerEmail = email.toLowerCase().trim();
    return courseLogs.some(log => {
      if (!log.logs || log.logs.length === 0) return false;
      return log.logs.some(line => line && line.toLowerCase().includes(lowerEmail));
    });
  };

  // Course qualification / position / department eligibility checker
  const isUserEligibleForCourse = (
    userPosition: string,
    userId: string,
    userDepartment: string,
    targetPositions?: string[],
    targetDepartments?: string[],
    targetPersonnelIds?: string[]
  ): boolean => {
    const hasPositions = Boolean(targetPositions && targetPositions.length > 0);
    const hasDepartments = Boolean(targetDepartments && targetDepartments.length > 0);
    const hasPersonnel = Boolean(targetPersonnelIds && targetPersonnelIds.length > 0);
    if (!hasPositions && !hasDepartments && !hasPersonnel) return true;

    const isPositionMatched = hasPositions && targetPositions!.some(target => matchPosition(userPosition, target));
    const isDepartmentMatched = hasDepartments && targetDepartments!.includes(userDepartment);
    const isUserMatched = hasPersonnel && targetPersonnelIds!.includes(userId);

    return isPositionMatched || isDepartmentMatched || isUserMatched;
  };

  // Load email templates with auto-migration
  useEffect(() => {
    const unsub = onSnapshot(doc(db, 'settings', 'email_templates'), async (snap) => {
      let rSub = DEFAULT_REGISTER_SUBJECT;
      let rHtml = DEFAULT_REGISTER_HTML;
      let cSub = DEFAULT_CHECKIN_SUBJECT;
      let cHtml = DEFAULT_CHECKIN_HTML;

      if (snap.exists()) {
        const tData = snap.data();
        rSub = tData.registerSubject || DEFAULT_REGISTER_SUBJECT;
        rHtml = tData.registerHtml || DEFAULT_REGISTER_HTML;
        cSub = tData.checkinSubject || DEFAULT_CHECKIN_SUBJECT;
        cHtml = tData.checkinHtml || DEFAULT_CHECKIN_HTML;

        // Auto-migrate if database contains old default values (specifically for registering)
        const isOldSubject = rSub === "ยืนยันการลงทะเบียนเข้าอบรม: {course_title}" || 
                             rSub.startsWith("✨ ยืนยันการลงทะเบียนสัมมนากรณีพิเศษสำเร็จ") ||
                             rSub.startsWith("[SUCCESS] ยืนยันการลงทะเบียนสัมมนากรณีพิเศษสำเร็จ");
                             
        const isOldHtml = rHtml.includes("ระบบได้ทำรายการลงทะเบียนสำหรับท่านเรียบร้อยแล้วค่ะ") || 
                           rHtml.includes("หลักสูตรอบรมพัฒนาสถาบันคุณภาพการศึกษา มหาวิทยาลัยกรุงเทพ") || 
                           rHtml.includes("ระบบได้ทำรายการสำรองที่นั่งสัมมนาสำหรับคุณเรียบร้อยแล้วค่ะ") ||
                           rHtml.includes("สำรองที่นั่ง/ลงทะเบียนสำเร็จ") ||
                           !rHtml.includes("ยืนยันการลงทะเบียนอบรมสำเร็จ");

        if (isOldSubject || isOldHtml) {
          console.log("[Auto-Migration Participant] Migrating email templates to the latest version requested by the user...");
          try {
            const newSubject = isOldSubject ? DEFAULT_REGISTER_SUBJECT : rSub;
            const newHtml = isOldHtml ? DEFAULT_REGISTER_HTML : rHtml;
            
            await setDoc(doc(db, 'settings', 'email_templates'), {
              registerSubject: newSubject,
              registerHtml: newHtml,
              checkinSubject: cSub,
              checkinHtml: cHtml,
              updatedAt: new Date().toISOString()
            }, { merge: true });
            
            console.log("[Auto-Migration Participant] Successfully updated email templates in Firestore!");
            setEmailTemplates({
              registerSubject: newSubject,
              registerHtml: newHtml,
              checkinSubject: cSub,
              checkinHtml: cHtml
            });
            return;
          } catch (e) {
            console.error("[Auto-Migration Participant] Failed to migrate templates in Firestore:", e);
          }
        }
      } else {
        // Initialize default templates in database if not present
        try {
          await setDoc(doc(db, 'settings', 'email_templates'), {
            registerSubject: rSub,
            registerHtml: rHtml,
            checkinSubject: cSub,
            checkinHtml: cHtml,
            updatedAt: new Date().toISOString()
          });
        } catch (e) {
          console.error("Failed to initialize empty email templates:", e);
        }
      }

      setEmailTemplates({
        registerSubject: rSub,
        registerHtml: rHtml,
        checkinSubject: cSub,
        checkinHtml: cHtml
      });
    });
    return unsub;
  }, []);

  // Format email payload replacing dynamic tokens
  const formatEmailPayload = (action: 'register' | 'checkin', course: Course, name: string, email: string) => {
    const subjectTemplate = action === 'register' 
      ? emailTemplates.registerSubject 
      : emailTemplates.checkinSubject;
    const htmlTemplate = action === 'register' 
      ? emailTemplates.registerHtml 
      : emailTemplates.checkinHtml;

    const getCleanOrigin = () => {
      let origin = window.location.origin;
      origin = origin.replace(/\.run\.app\./gi, '.run.app');
      if (origin.endsWith('/')) {
        origin = origin.slice(0, -1);
      }
      return origin;
    };

    const getPosterAttachmentData = (url: string) => {
      if (url && url.startsWith('data:image/')) {
        const parts = url.split(',');
        if (parts.length === 2) {
          const header = parts[0];
          const base64 = parts[1];
          const mimeMatch = header.match(/data:(image\/[^;]+);base64/);
          if (mimeMatch) {
            return {
              inlinePosterBase64: base64,
              inlinePosterContentType: mimeMatch[1]
            };
          }
        }
      }
      return null;
    };

    const replaceTokens = (text: string) => {
      if (!text) return '';
      const regLink = `${getCleanOrigin()}/?courseId=${course.id}`;
      const surveyLink = `${getCleanOrigin()}/?courseId=${course.id}&action=feedback&learner=${encodeURIComponent(email)}`;
      const posterUrl = course.posterUrl || '';
      
      let posterHtml = '';
      if (posterUrl) {
        posterHtml = `
          <div style="text-align: center; margin: 20px 0;">
            <img src="${posterUrl}" alt="${course.title}" style="max-width: 100%; max-height: 350px; border-radius: 10px; border: 1px solid #e2e8f0; box-shadow: 0 6px 12px rgba(0,0,0,0.08);" />
          </div>
        `;
      }

      return text
        .replace(/{learner_name}/g, name)
        .replace(/{course_title}/g, formatNoBreakHyphens(course.title))
        .replace(/{course_date}/g, formatThaiDateRange(course.date, course.endDate))
        .replace(/{course_time}/g, course.time)
        .replace(/{course_location}/g, formatNoBreakHyphens(course.location))
        .replace(/{course_description}/g, formatNoBreakHyphens(course.description || ''))
        .replace(/{register_link}/g, regLink)
        .replace(/{survey_link}/g, surveyLink)
        .replace(/{course_poster_url}/g, posterUrl)
        .replace(/{course_poster_html}/g, posterHtml)
        .replace(/{course_poster}/g, posterHtml);
    };

    const posterAttach = getPosterAttachmentData(course.posterUrl || '');
    let finalHtml = replaceTokens(htmlTemplate);
    if (posterAttach && course.posterUrl) {
      finalHtml = finalHtml.split(course.posterUrl).join('cid:course_poster_cid');
    }

    return {
      action,
      email,
      name,
      courseTitle: course.title,
      date: course.date,
      time: course.time,
      location: course.location,
      subject: replaceTokens(subjectTemplate),
      htmlBody: finalHtml,
      ...(posterAttach ? {
        inlinePosterBase64: posterAttach.inlinePosterBase64,
        inlinePosterContentType: posterAttach.inlinePosterContentType
      } : {})
    };
  };

  // Load personnel info from Firestore in real-time with case-insensitive matching
  useEffect(() => {
    if (!cleanUserEmail) return;

    const unsubscribe = onSnapshot(collection(db, 'personnel'), (snap) => {
      const list: Personnel[] = [];
      snap.forEach(doc => {
        list.push(doc.data() as Personnel);
      });

      // Match current user case-insensitively by email
      const matched = list.find(p => p.email && p.email.trim().toLowerCase() === cleanUserEmail);

      if (matched) {
        setPersonnelId(matched.id || '');
        setProfileName(matched.name || userName);
        setDepartment(matched.department || (cleanUserEmail === 'panisara.l@bu.ac.th' ? 'สำนักมาตรฐานคุณภาพการศึกษา' : 'สำนักวิทยาการ'));
        setPosition(matched.position || (cleanUserEmail === 'panisara.l@bu.ac.th' ? 'ผู้บริหารระบบ สำนักมาตรฐานคุณภาพการศึกษา' : ''));
        setCurriculum(matched.curriculum || '-');
        setAcademicDepartment(matched.academicDepartment || '-');
        setPhone(matched.phone || '-');
        setHasDbProfile(true);
      } else {
        setHasDbProfile(false);
        if (cleanUserEmail === 'panisara.l@bu.ac.th') {
          setPersonnelId(prev => (prev && !prev.startsWith('BU-8') ? prev : 'BUQA-001'));
          setProfileName(userName || 'ปณิสรา ลี้สา');
          setDepartment('สำนักมาตรฐานคุณภาพการศึกษา');
          setPosition('ผู้บริหารระบบ สำนักมาตรฐานคุณภาพการศึกษา');
        } else {
          setPersonnelId(prev => {
            if (prev && !prev.startsWith('TEMP-') && !prev.startsWith('BU-')) return prev;
            return prev || ('BU-' + Math.floor(100000 + Math.random() * 900000));
          });
          setPosition('');
        }
      }
    }, (err) => {
      console.error('Error fetching personnel info:', err);
    });

    return () => unsubscribe();
  }, [cleanUserEmail, userName]);

  // Load Courses Real-time
  useEffect(() => {
    const unsub = onSnapshot(collection(db, 'courses'), (snap) => {
      const data: Course[] = [];
      snap.forEach(doc => {
        data.push({ id: doc.id, ...doc.data() } as Course);
      });
      // Sort: nearest dynamic date
      data.sort((a,b) => b.date.localeCompare(a.date));
      setCourses(data);
      setLoading(false);
    }, (err) => {
      handleFirestoreError(err, OperationType.GET, 'courses');
    });
    return unsub;
  }, []);

  // Load Registrations Real-time for logged-in user
  useEffect(() => {
    if (!cleanUserEmail) return;
    const unsub = onSnapshot(
      query(collection(db, 'registrations'), where('email', '==', cleanUserEmail)),
      (snap) => {
        const data: Registration[] = [];
        snap.forEach(doc => {
          data.push({ id: doc.id, ...doc.data() } as Registration);
        });
        setRegistrations(data);
      }, (err) => {
        handleFirestoreError(err, OperationType.GET, 'registrations');
      }
    );
    return unsub;
  }, [cleanUserEmail]);

  // Load Campaign Logs Real-time
  useEffect(() => {
    const unsub = onSnapshot(collection(db, 'campaign_logs'), (snap) => {
      const data: CampaignLog[] = [];
      snap.forEach(doc => {
        data.push({ id: doc.id, ...doc.data() } as CampaignLog);
      });
      setCampaignLogs(data);
    }, (err) => {
      handleFirestoreError(err, OperationType.GET, 'campaign_logs');
    });
    return unsub;
  }, []);

  // Clear legacy URL redirect query state safely without routing to removed tabs
  useEffect(() => {
    if (initialCheckInCourseId) {
      clearInitialCheckIn();
    }
    if (initialFeedbackCourseId && clearInitialFeedback) {
      clearInitialFeedback();
    }
  }, [initialCheckInCourseId, clearInitialCheckIn, initialFeedbackCourseId, clearInitialFeedback]);

  const needsPreRegModal = (course: Course): boolean => {
    if (!course.requirePreQuestions) return false;
    const hasNotice = Boolean(course.preRegistrationNotice && course.preRegistrationNotice.trim() !== '');
    const hasQuestions = Boolean(course.preQuestions && course.preQuestions.length > 0);
    return hasNotice || hasQuestions;
  };

  const isPreRegComplete = (() => {
    if (!preRegModalCourse) return false;
    const questions = preRegModalCourse.preQuestions || [];
    return questions.every((q) => {
      const ans = preAnswers[q.id] || '';
      const hasTrimmed = ans.trim().length > 0;
      if (!q.required) {
        if ((q.type === 'text' || q.type === 'textarea') && hasTrimmed) {
          return validatePreAnswer(ans).isValid;
        }
        return true;
      }
      if (q.type === 'text' || q.type === 'textarea') {
        return validatePreAnswer(ans).isValid;
      }
      return hasTrimmed;
    });
  })();

  const checkEnrollmentEligibility = (course: Course): boolean => {
    if (!personnelId) {
      setPortalToast({
        type: 'error',
        message: 'กรุณากรอกรหัสบุคลากรของท่านก่อนทำการลงทะเบียน',
      });
      return false;
    }

    if (course.restrictToTargets === true) {
      if (!isUserInvitedToCourse(course.id, cleanUserEmail)) {
        setPortalToast({
          type: 'error',
          message: `ขออภัย โครงการอบรม "${course.title}" นี้เปิดให้ลงทะเบียนเฉพาะผู้ที่ได้รับอีเมลเชิญผ่านระบบเท่านั้น`,
        });
        return false;
      }
    }

    if (course.registrationCloseTime && new Date() > new Date(course.registrationCloseTime)) {
      setPortalToast({
        type: 'error',
        message: 'ขออภัย ระบบได้ปิดรับการลงทะเบียนสำหรับโครงการนี้เรียบร้อยแล้ว',
      });
      return false;
    }

    if (course.restrictToTargets === true) {
      if (
        (course.targetPositions && course.targetPositions.length > 0) ||
        (course.targetDepartments && course.targetDepartments.length > 0) ||
        (course.targetPersonnelIds && course.targetPersonnelIds.length > 0)
      ) {
        if (!isUserEligibleForCourse(position, personnelId, department, course.targetPositions, course.targetDepartments, course.targetPersonnelIds)) {
          setPortalToast({
            type: 'error',
            message: `ขออภัย โครงการอบรมนี้จำกัดสิทธิ์เฉพาะกลุ่มเป้าหมาย หน่วยงาน หรือรายชื่อบุคคลที่กำหนดเท่านั้น`,
          });
          return false;
        }
      }
    }
    return true;
  };

  const handleEnrollClick = (course: Course) => {
    if (!checkEnrollmentEligibility(course)) return;
    if (needsPreRegModal(course)) {
      setPreAnswers({});
      setPreAnswerTouched({});
      setPreRegModalCourse(course);
      return;
    }
    handleRegister(course);
  };

  // Registers for a training seat
  const handleRegister = async (
    course: Course,
    preRegData?: { preAnswers?: Record<string, string>; noticeAcknowledged?: boolean }
  ) => {
    if (!checkEnrollmentEligibility(course)) return;

    if (needsPreRegModal(course)) {
      const questions = course.preQuestions || [];
      for (const q of questions) {
        const val = preRegData?.preAnswers?.[q.id] || '';
        const hasTrimmed = val.trim().length > 0;
        if (!q.required && !hasTrimmed) continue;
        if (q.type === 'text' || q.type === 'textarea') {
          const check = validatePreAnswer(val);
          if (!check.isValid) {
            setPreAnswerTouched(prev => ({ ...prev, [q.id]: true }));
            preRegInputRefs.current[q.id]?.focus();
            setPortalToast({
              type: 'error',
              message: `${q.question}: ${check.error}`,
            });
            return;
          }
        } else if (q.required && !hasTrimmed) {
          setPreAnswerTouched(prev => ({ ...prev, [q.id]: true }));
          preRegInputRefs.current[q.id]?.focus();
          setPortalToast({
            type: 'error',
            message: `กรุณาเลือกคำตอบสำหรับข้อ "${q.question}"`,
          });
          return;
        }
      }
    }
    
    setSubmitting(true);

    // Live safety check: fetch the freshest database course details to prevent race conditions
    try {
      const courseSnap = await getDoc(doc(db, 'courses', course.id));
      if (courseSnap.exists()) {
        const latestCourse = courseSnap.data() as Course;
        if (latestCourse.maxSeats && latestCourse.maxSeats > 0) {
          if ((latestCourse.registeredCount || 0) >= latestCourse.maxSeats) {
            setPortalToast({
              type: 'error',
              message: `ขออภัย โครงการอบรมนี้มีผู้ลงทะเบียนเต็มจำนวนที่นั่งเรียบร้อยแล้ว (${latestCourse.maxSeats} ที่นั่ง)`,
            });
            setSubmitting(false);
            return;
          }
        }
      }
    } catch (err) {
      console.error("Error verifying seats:", err);
    }

    const sanitizedPreAnswers: Record<string, string> = {};
    if (preRegData?.preAnswers) {
      Object.entries(preRegData.preAnswers).forEach(([k, v]) => {
        if (typeof v === 'string') {
          const cleanVal = normalizePreAnswerText(v);
          if (cleanVal !== '') {
            sanitizedPreAnswers[k] = cleanVal;
          }
        }
      });
    }

    const existingReg = validRegistrations.find(r => r.courseId === course.id);
    const wasAttending = Boolean(existingReg && isAttendingRegistration(existingReg));

    const id = `${course.id}_${cleanUserEmail.replace(/\./g, '_')}`;
    const newReg: Registration = {
      id,
      courseId: course.id,
      email: cleanUserEmail,
      personnelId,
      name: profileName || userName,
      position: position || '-',
      department,
      curriculum: curriculum || '-',
      academicDepartment: academicDepartment || '-',
      registeredAt: existingReg?.registeredAt || new Date().toISOString(),
      checkedIn: false,
      attendanceStatus: 'attending',
      ...(Object.keys(sanitizedPreAnswers).length > 0 ? { preAnswers: sanitizedPreAnswers } : {}),
      ...(typeof preRegData?.noticeAcknowledged === 'boolean'
        ? { noticeAcknowledged: preRegData.noticeAcknowledged }
        : {})
    };

    try {
      await setDoc(doc(db, 'registrations', id), newReg);
      // Increment course registration count only if user was not already attending
      if (!wasAttending) {
        await updateDoc(doc(db, 'courses', course.id), {
          registeredCount: increment(1)
        });
      }

      // --- Google Apps Script Automated Registration & Calendar Invite ---
      const emailPayload = formatEmailPayload('register', course, profileName || userName, cleanUserEmail);

      if (gasUrl) {
        try {
          await sendGasWebhook(gasUrl, emailPayload);
          setPortalToast({
            type: 'success',
            message: `ลงทะเบียน "${course.title}" สำเร็จ ระบบได้ส่งอีเมลยืนยันและคำเชิญลง Google Calendar ให้ท่านเรียบร้อยแล้ว`,
          });
        } catch (gasErr: any) {
          console.error('GAS registration hook connection failed:', gasErr);
          setPortalToast({
            type: 'warning',
            message: `ลงทะเบียน "${course.title}" สำเร็จแล้ว แต่ไม่สามารถส่งอีเมลยืนยันได้ (${gasErr.message || 'โปรดตรวจสอบโควต้าอีเมล'})`,
          });
        }
      } else {
        // Simulation log for debugging
        console.warn('--- REGISTRATION EMAIL & CALENDAR SIMULATION (No GAS App URL provided) ---');
        console.warn(`Sent registration confirmation and Google Calendar invitation to ${cleanUserEmail} for "${course.title}"`);
        setPortalToast({
          type: 'success',
          message: `ลงทะเบียน "${course.title}" สำเร็จเรียบร้อยแล้ว (โหมดจำลองการส่งอีเมล)`,
        });
      }

      setPreRegModalCourse(null);
      setPreAnswers({});
      setPreAnswerTouched({});
      setSelectedCourse(null);
    } catch (err) {
      console.error(err);
      setPortalToast({
        type: 'error',
        message: 'เกิดข้อผิดพลาดในการลงทะเบียน โปรดลองอีกครั้ง',
      });
    } finally {
      setSubmitting(false);
    }
  };

  // Opens Decline / Cannot Attend modal
  const handleOpenDeclineModal = (course: Course, existingReg?: Registration) => {
    setDeclineForm({
      personnelId: existingReg?.personnelId || personnelId || '',
      name: existingReg?.name || profileName || userName || '',
      email: cleanUserEmail,
      department: existingReg?.department || department || '',
      reason: existingReg?.attendanceStatus === 'declined' ? (existingReg.declineReason || '') : '',
    });
    setDeclineReasonTouched(false);
    setDeclineModalCourse(course);
  };

  // Submits Decline / Cannot Attend reason
  const handleSubmitDecline = async () => {
    if (!declineModalCourse) return;
    setDeclineReasonTouched(true);

    if (!declineForm.personnelId.trim() || !declineForm.name.trim() || !declineForm.department.trim()) {
      setPortalToast({
        type: 'error',
        message: 'กรุณากรอกข้อมูลรหัสบุคลากร ชื่อ-นามสกุล และหน่วยงานให้ครบถ้วน',
      });
      return;
    }

    const reasonCheck = validateDeclineReason(declineForm.reason);
    if (!reasonCheck.isValid) {
      setPortalToast({
        type: 'error',
        message:
          reasonCheck.error ||
          `กรุณาระบุเหตุผลที่ไม่สามารถเข้าร่วมอบรม (อย่างน้อย ${DECLINE_REASON_MIN_LENGTH} ตัวอักษร)`,
      });
      return;
    }

    setSubmitting(true);
    const course = declineModalCourse;
    const normalizedReason = normalizePreAnswerText(declineForm.reason);
    const existingReg = validRegistrations.find(r => r.courseId === course.id);
    const wasAttending = Boolean(existingReg && isAttendingRegistration(existingReg));
    const id = `${course.id}_${cleanUserEmail.replace(/\./g, '_')}`;

    const declineReg: Registration = {
      id,
      courseId: course.id,
      email: cleanUserEmail,
      personnelId: declineForm.personnelId.trim(),
      name: declineForm.name.trim(),
      position: position || existingReg?.position || '-',
      department: declineForm.department.trim(),
      curriculum: curriculum || existingReg?.curriculum || '-',
      academicDepartment: academicDepartment || existingReg?.academicDepartment || '-',
      registeredAt: existingReg?.registeredAt || new Date().toISOString(),
      checkedIn: false,
      checkedInAt: null,
      attendanceStatus: 'declined',
      declineReason: normalizedReason,
    };

    try {
      await setDoc(doc(db, 'registrations', id), declineReg);
      if (wasAttending && (course.registeredCount || 0) > 0) {
        await updateDoc(doc(db, 'courses', course.id), {
          registeredCount: increment(-1),
        });
      }
      setDeclineModalCourse(null);
      setDeclineReasonTouched(false);
      setPortalToast({
        type: 'success',
        message: `บันทึกแจ้งไม่สามารถเข้าร่วมหลักสูตร "${course.title}" เรียบร้อยแล้ว`,
      });
    } catch (err) {
      console.error('Decline submission error:', err);
      setPortalToast({
        type: 'error',
        message: 'เกิดข้อผิดพลาดในการบันทึกข้อมูล โปรดลองอีกครั้ง',
      });
    } finally {
      setSubmitting(false);
    }
  };

  // Cancels a seat registration
  const handleCancelRegistration = async (course: Course, registration: Registration) => {
    setSubmitting(true);
    try {
      await deleteDoc(doc(db, 'registrations', registration.id));
      if (isAttendingRegistration(registration) && (course.registeredCount || 0) > 0) {
        await updateDoc(doc(db, 'courses', course.id), {
          registeredCount: increment(-1),
        });
      }
      setCancelTarget(null);
      setPortalToast({
        type: 'success',
        message: `ยกเลิกการลงทะเบียนหลักสูตร "${course.title}" เรียบร้อยแล้ว`,
      });
    } catch (err: any) {
      console.error('Cancel registration error:', err);
      const isPermDenied =
        err?.code === 'permission-denied' ||
        String(err?.message || '').toLowerCase().includes('permission');
      setCancelTarget(null);
      setPortalToast({
        type: 'error',
        message: isPermDenied
          ? 'สิทธิ์ปัจจุบันไม่สามารถยกเลิกการลงทะเบียนได้โดยตรง กรุณาติดต่อสำนักมาตรฐานคุณภาพการศึกษา (buqa@bu.ac.th)'
          : `ไม่สามารถยกเลิกการลงทะเบียนได้: ${err?.message || 'โปรดลองใหม่อีกครั้ง'}`,
      });
    } finally {
      setSubmitting(false);
    }
  };

  // Filter Catalog
  const visibleCourses = courses.filter(c => c.visible !== false && c.archived !== true);
  const filteredCourses = visibleCourses.filter(c => {
    const matchesSearch =
      c.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
      c.speaker.toLowerCase().includes(searchQuery.toLowerCase());
    if (!matchesSearch) return false;

    const reg = validRegistrations.find(r => r.courseId === c.id);
    const isAttending = Boolean(reg && isAttendingRegistration(reg));
    const isDeclined = Boolean(reg && !isAttendingRegistration(reg));
    if (catalogFilter === 'registered') return isAttending;
    if (catalogFilter === 'open') {
      const closed = c.registrationCloseTime ? (new Date() > new Date(c.registrationCloseTime)) : false;
      const full = c.maxSeats ? ((c.registeredCount || 0) >= c.maxSeats) : false;
      return !closed && !full && !isAttending && !isDeclined;
    }
    return true;
  });

  return (
    <div className="max-w-6xl mx-auto py-8 px-4 sm:px-6" id="participant-portal">
      {/* Soft Pastel Lavender-Peach Header & Metric Highlight Banner */}
      <section className="bg-gradient-to-br from-[#F5F3FF] via-[#FDFBFF] to-[#FFF4EC] text-[#2E1F47] rounded-3xl p-6 md:p-8 shadow-sm border border-[#DDD6FE] border-b-2 border-b-[#FDBA74] mb-8 space-y-6" id="portal-header-banner">
        <header className="flex flex-col md:flex-row md:items-center justify-between gap-5 border-b border-[#E9E4F5] pb-6" id="portal-header">
          <div className="min-w-0">
            <p className="text-[11px] sm:text-xs font-bold tracking-normal text-[#6D28D9] flex items-start sm:items-center gap-2.5 leading-snug">
              <span className="inline-block w-5 h-0.5 bg-[#FB923C] rounded-full shrink-0 mt-2 sm:mt-0" aria-hidden="true" />
              <span className="break-words">สำนักมาตรฐานคุณภาพการศึกษา Education Quality and Standards Office</span>
            </p>
            <h1 className="text-2xl sm:text-3xl font-extrabold text-[#2E1F47] mt-2 tracking-tight">
              ระบบบริหารจัดการการอบรม{' '}
              <span className="text-[#EA580C]">สำนักมาตรฐานคุณภาพการศึกษา</span>
            </h1>
            <p className="text-[#4C3575] text-xs sm:text-sm mt-1.5 font-medium" id="user-display-meta">
              เพื่อยกระดับและขับเคลื่อนการประกันคุณภาพตามเกณฑ์ EdPEx และ AUN-QA version 4.0
            </p>
          </div>
          <div className="flex items-center gap-3 shrink-0">
            <button
              onClick={onLogout}
              className="inline-flex items-center gap-2 border border-[#DDD6FE] bg-white text-[#2E1F47] hover:bg-[#FFF4EC] hover:border-[#FDBA74] px-5 py-2.5 rounded-full text-xs sm:text-sm transition duration-150 min-h-[44px] font-bold cursor-pointer shadow-xs"
              id="btn-portal-logout"
            >
              <LogOut className="h-4 w-4 text-[#EA580C]" />
              <span>ออกจากระบบ</span>
            </button>
          </div>
        </header>

        {/* Simplified 2-Card Metric Highlight Strip */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4" id="portal-metric-strip">
          <div className="bg-white/95 text-[#2E1F47] rounded-2xl p-5 border border-[#DDD6FE] border-b-2 border-b-[#A78BFA] flex items-center justify-between shadow-xs">
            <div>
              <p className="text-[11px] font-bold uppercase tracking-widest text-[#6D28D9]">
                หลักสูตรเปิดอบรม
              </p>
              <div className="text-2xl sm:text-3xl font-extrabold mt-1 tabular-nums text-[#2E1F47]">
                {visibleCourses.length} <span className="text-sm font-semibold text-[#64748B]">หลักสูตร</span>
              </div>
            </div>
            <div className="w-11 h-11 rounded-full bg-[#EDE9FE] text-[#6D28D9] flex items-center justify-center shrink-0">
              <BookOpen className="h-5 w-5" />
            </div>
          </div>

          <div className="bg-[#FFF4EC] text-[#7C2D12] rounded-2xl p-5 border border-[#FED7AA] border-b-2 border-b-[#FB923C] shadow-xs flex items-center justify-between">
            <div>
              <p className="text-[11px] font-bold uppercase tracking-widest text-[#9A3412]">
                ลงทะเบียนของฉัน
              </p>
              <div className="text-2xl sm:text-3xl font-extrabold mt-1 tabular-nums text-[#7C2D12]">
                {attendingRegistrations.length} <span className="text-sm font-semibold text-[#9A3412]">หลักสูตร</span>
              </div>
              {declinedRegistrations.length > 0 && (
                <p className="text-[11px] font-semibold text-rose-700 mt-0.5 tabular-nums">
                  แจ้งไม่สามารถเข้าร่วม {declinedRegistrations.length} หลักสูตร
                </p>
              )}
            </div>
            <div className="w-11 h-11 rounded-full bg-[#EA580C] text-white flex items-center justify-center shrink-0">
              <CheckCircle2 className="h-5 w-5" />
            </div>
          </div>
        </div>
      </section>

      {/* INSTRUCTOR PROFILE CARD */}
      <div className="bg-white border border-[#E9E4F5] border-b-2 border-b-[#FDBA74] rounded-3xl p-6 shadow-sm mb-8 relative overflow-hidden" id="instructor-profile-card">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6 pb-5 border-b border-[#E9E4F5]">
          <div className="flex items-center gap-4">
            <div className="bg-[#EDE9FE] rounded-full flex items-center justify-center text-[#6D28D9] w-12 h-12 shrink-0 shadow-xs">
              <User className="h-6 w-6 stroke-[1.75]" />
            </div>
            <div>
              <div className="flex items-center gap-2 mb-0.5">
                <span className="inline-block w-4 h-0.5 bg-[#FB923C] rounded-full" aria-hidden="true" />
                <span className="text-[10px] font-bold tracking-[0.14em] uppercase text-[#EA580C]">Personnel Profile</span>
              </div>
              <div className="flex flex-wrap items-center gap-2.5">
                <h2 className="text-lg sm:text-xl font-extrabold text-[#2E1F47] tracking-tight">
                  ข้อมูล<span className="text-[#EA580C]">โปรไฟล์บุคลากร</span>
                </h2>
                {hasDbProfile ? (
                  <span className="inline-flex items-center gap-1 text-emerald-800 font-bold text-[10px] uppercase tracking-wider bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 rounded-full">
                    <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                    <span>VERIFIED PROFILE</span>
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 text-amber-800 font-bold text-[10px] uppercase tracking-wider bg-amber-50 border border-amber-200 px-2.5 py-0.5 rounded-full">
                    <AlertCircle className="h-3.5 w-3.5 text-amber-600" />
                    <span>UNSYNCED</span>
                  </span>
                )}
              </div>
              <p className="text-xs text-[#64748B] mt-0.5">
                ข้อมูลส่วนบุคคลสำหรับใช้ในการลงทะเบียน ออกใบวุฒิบัตร และจัดทำสถิติรายงานการอบรม
              </p>
            </div>
          </div>
        </div>

        {/* 6 Grid Field Displays */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 mb-6">
          <div className="space-y-1.5">
            <label className="text-[11px] font-bold text-[#64748B] uppercase tracking-wider block">
              รหัสบุคลากร
            </label>
            <div className="w-full bg-[#F8F7FC] border border-[#E9E4F5] px-4 py-3 rounded-2xl text-[#2E1F47] font-bold text-sm tracking-wide flex items-center justify-between tabular-nums">
              <span>{personnelId || 'ยังไม่ได้ระบุ'}</span>
              {!hasDbProfile && personnelId.startsWith('BU-8') && (
                <span className="text-[10px] font-bold text-amber-800 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded-full">ชั่วคราว</span>
              )}
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="text-[11px] font-bold text-[#64748B] uppercase tracking-wider block">
              ชื่อ-นามสกุล
            </label>
            <div className="w-full bg-[#F8F7FC] border border-[#E9E4F5] px-4 py-3 rounded-2xl text-[#2E1F47] font-bold text-sm">
              {profileName || userName}
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="text-[11px] font-bold text-[#64748B] uppercase tracking-wider block">
              อีเมลมหาวิทยาลัย
            </label>
            <div className="w-full bg-[#F8F7FC] border border-[#E9E4F5] px-4 py-3 rounded-2xl text-[#2E1F47] font-semibold text-sm font-mono truncate">
              {userEmail}
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="text-[11px] font-bold text-[#64748B] uppercase tracking-wider block">
              หน่วยงาน / คณะ
            </label>
            <div className="w-full bg-[#F8F7FC] border border-[#E9E4F5] px-4 py-3 rounded-2xl text-[#2E1F47] font-bold text-sm truncate">
              {department || 'สำนักมาตรฐานคุณภาพการศึกษา'}
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="text-[11px] font-bold text-[#64748B] uppercase tracking-wider block">
              ตำแหน่งงานประจำ
            </label>
            <div className="w-full bg-[#F8F7FC] border border-[#E9E4F5] px-4 py-3 rounded-2xl text-[#2E1F47] font-bold text-sm truncate">
              {position || 'บุคลากรทั่วไป'}
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="text-[11px] font-bold text-[#64748B] uppercase tracking-wider block">
              หลักสูตร / ภาควิชา
            </label>
            <div className="w-full bg-[#F8F7FC] border border-[#E9E4F5] px-4 py-3 rounded-2xl text-[#2E1F47] font-medium text-sm truncate">
              {curriculum && curriculum !== '-' ? curriculum : (academicDepartment && academicDepartment !== '-' ? academicDepartment : '-')}
            </div>
          </div>
        </div>

        {/* Dynamic Status Banner */}
        {hasDbProfile ? (
          <div className="bg-[#F8F7FC] border border-[#E9E4F5] rounded-2xl p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs text-[#4C3575]">
            <div className="flex items-center gap-2 font-semibold">
              <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
              <span>ข้อมูลโปรไฟล์ของท่านได้รับการยืนยันและซิงค์กับฐานข้อมูลบุคลากรมหาวิทยาลัยกรุงเทพเรียบร้อยแล้ว</span>
            </div>
            <span className="text-[11px] text-[#64748B] font-medium">
              (ระบบจำกัดสิทธิ์เฉพาะแอดมินในการแก้ไขข้อมูล)
            </span>
          </div>
        ) : (
          <div className="bg-[#FFF4EC] border border-[#FED7AA] rounded-2xl p-4 flex items-start gap-2.5">
            <AlertTriangle className="h-5 w-5 text-[#EA580C] shrink-0 mt-0.5" />
            <div>
              <p className="text-xs text-[#7C2D12] font-bold leading-relaxed">
                * ข้อมูลโปรไฟล์ถูกซิงค์จากฐานข้อมูลบุคลากรทางการ
              </p>
              <p className="text-[11px] text-[#9A3412] mt-0.5">
                หากข้อมูลของท่านไม่ถูกต้อง กรุณาติดต่อผู้ดูแลระบบ (Admin) หรือสำนักมาตรฐานคุณภาพการศึกษา เพื่อดำเนินการปรับปรุงข้อมูลในฐานระบบ
              </p>
            </div>
          </div>
        )}
      </div>

      {/* Simplified 2-Tab Navigation Menu */}
      <div className="bg-white border border-[#E9E4F5] rounded-full p-1.5 flex flex-wrap gap-1.5 mb-8 shadow-xs w-fit max-w-full" id="portal-tabs">
        <button
          onClick={() => setActiveTab('catalog')}
          className={`px-4 py-2.5 rounded-full font-bold text-xs sm:text-sm transition duration-150 min-h-[42px] cursor-pointer ${
            activeTab === 'catalog'
              ? 'bg-[#7C3AED] text-white shadow-xs'
              : 'text-[#4C3575] hover:bg-[#F5F3FF]'
          }`}
          id="tab-catalog"
        >
          <div className="flex items-center gap-2">
            <BookOpen className="h-4 w-4" />
            <span>หลักสูตรการอบรมทั้งหมด</span>
            <span className={`px-2 py-0.5 rounded-full text-[11px] tabular-nums font-extrabold ${
              activeTab === 'catalog' ? 'bg-[#EA580C] text-white' : 'bg-[#EDE9FE] text-[#5B21B6]'
            }`}>
              {visibleCourses.length}
            </span>
          </div>
        </button>
        <button
          onClick={() => setActiveTab('registrations')}
          className={`px-4 py-2.5 rounded-full font-bold text-xs sm:text-sm transition duration-150 min-h-[42px] cursor-pointer ${
            activeTab === 'registrations'
              ? 'bg-[#7C3AED] text-white shadow-xs'
              : 'text-[#4C3575] hover:bg-[#F5F3FF]'
          }`}
          id="tab-registrations"
        >
          <div className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4" />
            <span>หลักสูตรที่ลงทะเบียนของฉัน</span>
            <span className={`px-2 py-0.5 rounded-full text-[11px] tabular-nums font-extrabold ${
              activeTab === 'registrations' ? 'bg-[#EA580C] text-white' : 'bg-[#EDE9FE] text-[#5B21B6]'
            }`}>
              {validRegistrations.length}
            </span>
          </div>
        </button>
      </div>

      {/* TABS CONTAINER */}
      {loading ? (
        <div className="flex flex-col space-y-6" aria-label="กำลังโหลดข้อมูลหลักสูตร">
          {[1, 2, 3].map((item) => (
            <div
              key={item}
              className="bg-white rounded-3xl border border-[#E9E4F5] shadow-sm p-5 md:p-6 flex flex-col md:flex-row gap-6 md:gap-8"
            >
              <div className="w-full md:w-[32%] lg:w-[30%] shrink-0">
                <div className="aspect-[3/4] w-full bg-[#F5F3FF] rounded-2xl animate-pulse" />
              </div>
              <div className="flex-1 flex flex-col justify-between space-y-4 py-1">
                <div className="space-y-3">
                  <div className="h-7 bg-[#F5F3FF] rounded-xl w-3/4 animate-pulse" />
                  <div className="h-4 bg-[#F5F3FF] rounded-lg w-full animate-pulse" />
                  <div className="h-4 bg-[#F5F3FF] rounded-lg w-5/6 animate-pulse" />
                  <div className="h-4 bg-[#F5F3FF] rounded-lg w-44 animate-pulse mt-3" />
                  <div className="h-24 bg-[#FFF9F5] border border-[#FED7AA]/60 rounded-2xl w-full animate-pulse my-4" />
                  <div className="h-4 bg-[#F5F3FF] rounded-lg w-48 animate-pulse" />
                </div>
                <div className="flex justify-end pt-4 border-t border-[#E9E4F5]">
                  <div className="h-11 bg-[#F5F3FF] rounded-full w-48 animate-pulse" />
                </div>
              </div>
            </div>
          ))}
        </div>
      ) : activeTab === 'catalog' ? (
        /* CATALOG TAB */
        <div>
          {/* Search & Outline Pill Filters */}
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-6" id="search-section">
            <div className="relative flex-1">
              <Search className="absolute left-4 top-1/2 -translate-y-1/2 h-4 w-4 text-[#8B5CF6]" />
              <input
                type="text"
                placeholder="ค้นหาตามชื่อหลักสูตรอบรม หรือชื่อวิทยากร..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full bg-white border border-[#DDD6FE] text-[#2E1F47] py-3 pl-11 pr-4 rounded-full text-sm focus:outline-none focus:ring-2 focus:ring-[#7C3AED]/15 focus:border-[#7C3AED] transition shadow-xs"
                id="input-catalog-search"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setCatalogFilter('all')}
                className={`px-4 py-2 rounded-full text-xs font-bold border transition cursor-pointer ${
                  catalogFilter === 'all'
                    ? 'bg-[#7C3AED] border-[#7C3AED] text-white shadow-xs'
                    : 'bg-white border-[#E9E4F5] text-[#4C3575] hover:border-[#A78BFA] hover:bg-[#F5F3FF]'
                }`}
                id="filter-catalog-all"
              >
                ทั้งหมด ({visibleCourses.length})
              </button>
              <button
                type="button"
                onClick={() => setCatalogFilter('open')}
                className={`px-4 py-2 rounded-full text-xs font-bold border transition cursor-pointer ${
                  catalogFilter === 'open'
                    ? 'bg-[#7C3AED] border-[#7C3AED] text-white shadow-xs'
                    : 'bg-white border-[#E9E4F5] text-[#4C3575] hover:border-[#A78BFA] hover:bg-[#F5F3FF]'
                }`}
                id="filter-catalog-open"
              >
                เปิดลงทะเบียน
              </button>
              <button
                type="button"
                onClick={() => setCatalogFilter('registered')}
                className={`px-4 py-2 rounded-full text-xs font-bold border transition cursor-pointer ${
                  catalogFilter === 'registered'
                    ? 'bg-[#7C3AED] border-[#7C3AED] text-white shadow-xs'
                    : 'bg-white border-[#E9E4F5] text-[#4C3575] hover:border-[#A78BFA] hover:bg-[#F5F3FF]'
                }`}
                id="filter-catalog-registered"
              >
                ลงทะเบียนแล้ว ({attendingRegistrations.length})
              </button>
            </div>
          </div>

          <div className="flex flex-col space-y-6" id="course-list-grid">
            {filteredCourses.length === 0 ? (
              <div className="py-16 text-center text-[#64748B] bg-white border border-dashed border-[#DDD6FE] rounded-3xl">
                <BookOpen className="h-8 w-8 text-[#A78BFA] mx-auto mb-2" />
                <p className="font-bold text-sm text-[#2E1F47]">ไม่พบหลักสูตรอบรมที่ตรงกับเงื่อนไขการค้นหา</p>
                <p className="text-xs text-[#64748B] mt-1">ลองปรับคำค้นหาหรือเลือกตัวกรองทั้งหมดด้านบน</p>
              </div>
            ) : (
              filteredCourses.map((course) => {
                const regInfo = validRegistrations.find(r => r.courseId === course.id);
                const isRegistered = Boolean(regInfo && isAttendingRegistration(regInfo));
                const isDeclined = Boolean(regInfo && !isAttendingRegistration(regInfo));
                const isRegClosed = course.registrationCloseTime ? (new Date() > new Date(course.registrationCloseTime)) : false;
                const isFull = course.maxSeats ? ((course.registeredCount || 0) >= course.maxSeats) : false;
                const hasValidPoster = Boolean(course.posterUrl && !brokenPosterIds[course.id]);
                const remainingSeats = course.maxSeats && course.maxSeats > 0
                  ? Math.max(0, course.maxSeats - (course.registeredCount || 0))
                  : null;
                const isRestrictedRole = course.restrictToTargets === true &&
                  ((course.targetPositions && course.targetPositions.length > 0) ||
                   (course.targetDepartments && course.targetDepartments.length > 0) ||
                   (course.targetPersonnelIds && course.targetPersonnelIds.length > 0)) &&
                  !isUserEligibleForCourse(position, personnelId, department, course.targetPositions, course.targetDepartments, course.targetPersonnelIds);
                const isUninvited = course.restrictToTargets === true && !isUserInvitedToCourse(course.id, cleanUserEmail);

                return (
                  <article
                    key={course.id}
                    className={`bg-white rounded-3xl border shadow-sm p-5 md:p-6 flex flex-col md:flex-row gap-6 md:gap-8 hover:shadow-md transition-all duration-200 ${
                      isRegistered
                        ? 'border-[#C4B5FD] ring-1 ring-[#FDBA74]/40'
                        : isDeclined
                        ? 'border-rose-200 ring-1 ring-rose-100'
                        : 'border-[#E9E4F5] hover:border-[#C4B5FD]'
                    }`}
                    id={`card-course-${course.id}`}
                  >
                    {/* Left Column: Prominent Vertical Poster Showcase */}
                    <div className="w-full md:w-[32%] lg:w-[30%] shrink-0">
                      <div
                        className={`relative aspect-[3/4] w-full rounded-2xl overflow-hidden bg-[#F5F3FF] border border-[#E9E4F5] select-none ${
                          hasValidPoster ? 'cursor-pointer group' : ''
                        }`}
                        onClick={() => {
                          if (hasValidPoster && course.posterUrl) {
                            setSelectedPosterModal({ url: course.posterUrl, title: course.title });
                          }
                        }}
                        title={hasValidPoster ? 'คลิกเพื่อดูภาพโปสเตอร์ขนาดเต็ม' : undefined}
                        id={`banner-poster-${course.id}`}
                      >
                        {hasValidPoster && course.posterUrl ? (
                          <>
                            <img
                              src={course.posterUrl}
                              alt={course.title}
                              referrerPolicy="no-referrer"
                              onError={() =>
                                setBrokenPosterIds((prev) => ({ ...prev, [course.id]: true }))
                              }
                              className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                            />
                            <div className="absolute inset-0 bg-gradient-to-t from-[#2E1F47]/75 via-[#2E1F47]/15 to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-200 flex items-end justify-start p-3 pointer-events-none">
                              <span className="text-[11px] font-bold text-white bg-[#2E1F47]/90 backdrop-blur-xs px-3 py-1 rounded-full flex items-center gap-1.5 shadow-sm">
                                <Maximize2 className="h-3 w-3 text-[#FDBA74]" />
                                <span>ดูภาพโปสเตอร์เต็ม</span>
                              </span>
                            </div>
                          </>
                        ) : (
                          <div className="w-full h-full bg-gradient-to-br from-[#EDE9FE] via-[#F5F3FF] to-[#FFF4EC] text-[#2E1F47] p-6 flex flex-col items-center justify-center text-center relative">
                            <div className="w-14 h-14 rounded-2xl bg-[#7C3AED] text-white flex items-center justify-center mb-4 shadow-sm">
                              <BookOpen className="h-6 w-6" />
                            </div>
                            <span className="text-[11px] font-bold uppercase tracking-[0.2em] text-[#EA580C]">
                              BU TRAINING
                            </span>
                            <p className="font-bold text-[#2E1F47] text-base sm:text-lg mt-2.5 line-clamp-3 leading-snug max-w-[240px] whitespace-pre-line break-words">
                              {formatNoBreakHyphens(course.title)}
                            </p>
                          </div>
                        )}

                        {/* Top-Left Overlay Status Pill Badge */}
                        <div className="absolute top-3 left-3 pointer-events-none">
                          <span
                            className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1 text-xs font-semibold text-white shadow-sm ${
                              isRegistered
                                ? 'bg-emerald-600'
                                : isDeclined
                                ? 'bg-rose-600'
                                : isFull || isRegClosed
                                ? 'bg-slate-600'
                                : 'bg-[#EA580C]'
                            }`}
                          >
                            {isRegistered ? (
                              <>
                                <CheckCircle2 className="h-3.5 w-3.5" />
                                <span>ลงทะเบียนแล้ว</span>
                              </>
                            ) : isDeclined ? (
                              <>
                                <XCircle className="h-3.5 w-3.5" />
                                <span>แจ้งไม่เข้าร่วมแล้ว</span>
                              </>
                            ) : isFull ? (
                              <span>ที่นั่งเต็มแล้ว</span>
                            ) : isRegClosed ? (
                              <span>ปิดรับลงทะเบียน</span>
                            ) : (
                              <span>เปิดรับลงทะเบียน</span>
                            )}
                          </span>
                        </div>
                      </div>
                    </div>

                    {/* Right Column: Comprehensive Course Details & Direct Action */}
                    <div className="flex-1 min-w-0 flex flex-col justify-between">
                      <div>
                        {/* Title & Description */}
                        <h3
                          className="text-xl md:text-2xl font-bold text-[#2E1F47] leading-snug tracking-tight whitespace-pre-line break-words"
                          id={`title-course-${course.id}`}
                        >
                          {splitCourseTitleSegments(course.title).map((seg, segIdx) =>
                            seg.isGrouped ? (
                              <span
                                key={segIdx}
                                className="inline-block max-w-full md:whitespace-nowrap break-words"
                              >
                                {seg.text}
                              </span>
                            ) : (
                              <React.Fragment key={segIdx}>{seg.text}</React.Fragment>
                            )
                          )}
                        </h3>

                        {course.description && course.description.trim() !== '' && (
                          <p className="text-[#475569] text-sm md:text-base leading-relaxed mt-2.5 line-clamp-4 whitespace-pre-line break-words">
                            {formatNoBreakHyphens(course.description)}
                          </p>
                        )}

                        {/* Instructor Row */}
                        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-[#475569] font-medium mt-4">
                          <div className="flex items-center gap-2">
                            <User className="h-4 w-4 text-[#7C3AED] shrink-0" />
                            <span>
                              วิทยากร: <strong className="text-[#2E1F47] font-semibold">{course.speaker}</strong>
                            </span>
                          </div>
                          {course.hours && course.hours > 0 && (
                            <span className="inline-flex items-center gap-1.5 rounded-full bg-[#EDE9FE] text-[#5B21B6] px-3 py-0.5 text-xs font-bold tabular-nums">
                              <Clock className="h-3.5 w-3.5" />
                              <span>{course.hours} ชั่วโมงอบรม</span>
                            </span>
                          )}
                        </div>

                        {/* Soft Warm Peach Tinted Highlight Info Box */}
                        <div className="bg-[#FFF9F5] border border-[#FED7AA]/75 rounded-2xl p-4 my-4 space-y-2.5">
                          <div className="flex items-start gap-2.5 text-sm text-[#2E1F47]">
                            <Calendar className="h-4 w-4 text-[#EA580C] shrink-0 mt-0.5" />
                            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 tabular-nums">
                              <span className="font-bold">
                                วันที่อบรม: {formatThaiDateRange(course.date, course.endDate)}
                              </span>
                              <span className="text-[#94A3B8]" aria-hidden="true">·</span>
                              <span className="text-[#475569] font-medium">เวลา: {course.time} น.</span>
                            </div>
                          </div>

                          <div className="flex items-start gap-2.5 text-sm text-[#475569]">
                            <MapPin className="h-4 w-4 text-[#7C3AED] shrink-0 mt-0.5" />
                            <span>
                              สถานที่: <strong className="text-[#2E1F47] font-semibold whitespace-pre-wrap break-words">{formatNoBreakHyphens(course.location)}</strong>
                            </span>
                          </div>

                          {course.meetingUrl && course.meetingUrl.trim() !== '' && (
                            <div className="flex items-start gap-2.5 text-xs sm:text-sm pt-0.5">
                              <ExternalLink className="h-4 w-4 text-[#7C3AED] shrink-0 mt-0.5" />
                              <a
                                href={course.meetingUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="font-bold text-[#6D28D9] hover:text-[#EA580C] underline underline-offset-2 break-words"
                              >
                                เข้าร่วมห้องอบรมออนไลน์ / ลิงก์รายละเอียด
                              </a>
                            </div>
                          )}

                          {course.registrationCloseTime && (
                            <div className="flex items-start gap-2.5 text-xs text-[#64748B] tabular-nums pt-0.5">
                              <Clock className="h-3.5 w-3.5 text-[#EA580C] shrink-0 mt-0.5" />
                              <span>
                                ปิดรับลงทะเบียน: {new Date(course.registrationCloseTime).toLocaleString('th-TH')}
                              </span>
                            </div>
                          )}
                        </div>

                        {/* Seat Availability & Optional Eligibility */}
                        <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-[#475569]">
                          <div className="flex items-center gap-2 tabular-nums">
                            <Users className="h-4 w-4 text-[#7C3AED] shrink-0" />
                            {course.maxSeats && course.maxSeats > 0 ? (
                              <span>
                                ที่นั่งว่าง:{' '}
                                <strong className={`font-bold ${isFull ? 'text-rose-600' : 'text-[#EA580C]'}`}>
                                  {remainingSeats}
                                </strong>{' '}
                                / <strong className="text-[#2E1F47] font-semibold">{course.maxSeats}</strong> ที่นั่ง
                                <span className="text-xs text-[#64748B] ml-2">
                                  (ลงทะเบียนแล้ว {course.registeredCount || 0} คน)
                                </span>
                              </span>
                            ) : (
                              <span>
                                ผู้ลงทะเบียนแล้ว:{' '}
                                <strong className="text-[#EA580C] font-bold">{course.registeredCount || 0}</strong> ที่นั่ง
                                <span className="text-xs text-[#64748B] ml-2">(ไม่จำกัดจำนวน)</span>
                              </span>
                            )}
                          </div>

                          {course.restrictToTargets === true &&
                            ((course.targetPositions && course.targetPositions.length > 0) ||
                             (course.targetDepartments && course.targetDepartments.length > 0)) && (
                              <span className="text-xs text-[#64748B] font-medium">
                                เฉพาะ:{' '}
                                {[...(course.targetPositions || []), ...(course.targetDepartments || [])].join(' · ')}
                              </span>
                            )}
                        </div>
                        {isDeclined && (
                          <div className="mt-4 bg-rose-50/90 border border-rose-200 rounded-2xl p-3.5 flex items-start gap-2.5 text-xs text-rose-900">
                            <XCircle className="h-4 w-4 text-rose-600 shrink-0 mt-0.5" />
                            <div className="min-w-0">
                              <p className="font-bold text-rose-800">
                                ท่านได้แจ้งไม่สามารถเข้าร่วมอบรมในหลักสูตรนี้แล้ว
                              </p>
                              {regInfo?.declineReason && (
                                <p className="text-rose-700 mt-0.5 break-words">
                                  เหตุผล: {regInfo.declineReason}
                                </p>
                              )}
                            </div>
                          </div>
                        )}
                      </div>

                      {/* Bottom-Right Action Area */}
                      <div
                        className="flex flex-wrap items-center justify-end gap-3 mt-5 pt-4 border-t border-[#E9E4F5]"
                        id={isRegistered ? `actions-reg-${course.id}` : undefined}
                      >
                        {isRegistered ? (
                          <>
                            {regInfo && (
                              <button
                                type="button"
                                onClick={() => setPreviewRegId(regInfo.id)}
                                className="text-xs font-semibold text-[#5B21B6] hover:text-[#EA580C] hover:underline px-3 py-2 cursor-pointer whitespace-nowrap shrink-0"
                              >
                                ดูอีเมลยืนยันการลงทะเบียน
                              </button>
                            )}
                            {course?.hasCertificate === true && (
                              <button
                                type="button"
                                onClick={() => setShowCertCourse(course)}
                                className="bg-[#7C3AED] hover:bg-[#6D28D9] text-white font-bold pl-5 pr-2.5 py-2 rounded-full text-xs sm:text-sm transition duration-150 shadow-xs inline-flex items-center gap-3 min-h-[42px] cursor-pointer whitespace-nowrap shrink-0"
                                id={`btn-cert-${course.id}`}
                              >
                                <span className="flex items-center gap-2">
                                  <Award className="h-4 w-4 text-[#FDBA74]" />
                                  <span>พิมพ์วุฒิบัตร</span>
                                </span>
                                <span className="w-7 h-7 rounded-full bg-[#EA580C] text-white flex items-center justify-center shrink-0">
                                  <ArrowRight className="h-3.5 w-3.5" />
                                </span>
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => {
                                if (regInfo) {
                                  setCancelTarget({ course, registration: regInfo });
                                }
                              }}
                              disabled={submitting}
                              className="border border-rose-200 text-rose-700 hover:bg-rose-50 bg-white rounded-full px-5 py-2.5 text-xs sm:text-sm font-semibold transition duration-150 min-h-[42px] inline-flex items-center gap-2 cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-50"
                              id={`btn-cancel-reg-${course.id}`}
                            >
                              <span>ยกเลิกการลงทะเบียน</span>
                              <span aria-hidden="true">✕</span>
                            </button>
                          </>
                        ) : isDeclined ? (
                          <>
                            <button
                              type="button"
                              onClick={() => handleOpenDeclineModal(course, regInfo)}
                              disabled={submitting}
                              className="bg-white border border-rose-200 hover:bg-rose-50 text-rose-700 font-bold px-5 py-2.5 rounded-full text-xs sm:text-sm transition duration-150 inline-flex items-center gap-2 min-h-[44px] shadow-xs cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-50"
                              id={`btn-edit-decline-${course.id}`}
                            >
                              <Edit className="h-4 w-4 text-rose-600" />
                              <span>แก้ไขเหตุผลที่ไม่เข้าร่วม</span>
                            </button>
                            {!isRegClosed && !isFull && !isRestrictedRole && !isUninvited && (
                              <button
                                type="button"
                                onClick={() => handleEnrollClick(course)}
                                disabled={submitting}
                                className="bg-[#EA580C] hover:bg-[#C2410C] disabled:opacity-50 text-white font-bold pl-6 pr-2.5 py-2 rounded-full text-sm transition duration-150 inline-flex items-center gap-3 min-h-[44px] shadow-xs cursor-pointer whitespace-nowrap shrink-0"
                                id={`btn-enroll-${course.id}`}
                              >
                                <span>เปลี่ยนเป็นลงทะเบียนเข้าร่วม</span>
                                <span className="w-7 h-7 rounded-full bg-[#7C3AED] text-white flex items-center justify-center shrink-0">
                                  <ArrowRight className="h-3.5 w-3.5" />
                                </span>
                              </button>
                            )}
                          </>
                        ) : isRegClosed ? (
                          <button
                            type="button"
                            disabled={true}
                            className="bg-[#F8F7FC] border border-[#E9E4F5] text-slate-400 font-bold px-6 py-2.5 rounded-full text-xs sm:text-sm inline-flex items-center justify-center gap-2 min-h-[44px] whitespace-nowrap shrink-0"
                            id={`btn-enroll-closed-${course.id}`}
                          >
                            <AlertCircle className="h-4 w-4 text-slate-400" />
                            <span>ปิดรับลงทะเบียนแล้ว</span>
                          </button>
                        ) : isRestrictedRole ? (
                          <button
                            type="button"
                            disabled={true}
                            className="bg-[#F8F7FC] border border-[#E9E4F5] text-[#64748B] font-bold px-6 py-2.5 rounded-full text-xs sm:text-sm inline-flex items-center justify-center gap-2 min-h-[44px] whitespace-nowrap shrink-0"
                            id={`btn-enroll-restricted-${course.id}`}
                          >
                            <Lock className="h-4 w-4 text-[#8B5CF6]" />
                            <span>เฉพาะกลุ่มเป้าหมาย / บุคคลที่กำหนด</span>
                          </button>
                        ) : isUninvited ? (
                          <button
                            type="button"
                            disabled={true}
                            className="bg-[#F8F7FC] border border-[#E9E4F5] text-[#64748B] font-bold px-6 py-2.5 rounded-full text-xs sm:text-sm inline-flex items-center justify-center gap-2 min-h-[44px] whitespace-nowrap shrink-0"
                            id={`btn-enroll-uninvited-${course.id}`}
                          >
                            <Mail className="h-4 w-4 text-[#8B5CF6]" />
                            <span>ลงทะเบียนเฉพาะผู้ที่ได้รับอีเมลเชิญ</span>
                          </button>
                        ) : (
                          <>
                            {course.allowDecline === true && (
                              <button
                                type="button"
                                onClick={() => handleOpenDeclineModal(course)}
                                disabled={submitting}
                                className="bg-white border border-[#DDD6FE] hover:border-rose-300 hover:bg-rose-50 text-[#4C3575] hover:text-rose-700 font-bold px-5 py-2.5 rounded-full text-xs sm:text-sm transition duration-150 inline-flex items-center gap-2 min-h-[44px] shadow-xs cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-50"
                                id={`btn-decline-${course.id}`}
                              >
                                <XCircle className="h-4 w-4 text-rose-500" />
                                <span>ไม่สามารถเข้าร่วมได้</span>
                              </button>
                            )}
                            {isFull ? (
                              <button
                                type="button"
                                disabled={true}
                                className="bg-rose-50 border border-rose-200 text-rose-700 font-bold px-6 py-2.5 rounded-full text-xs sm:text-sm inline-flex items-center justify-center gap-2 min-h-[44px] whitespace-nowrap shrink-0"
                                id={`btn-enroll-full-${course.id}`}
                              >
                                <AlertCircle className="h-4 w-4 text-rose-600" />
                                <span>ที่นั่งเต็มแล้ว</span>
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => handleEnrollClick(course)}
                                disabled={submitting}
                                className="bg-[#EA580C] hover:bg-[#C2410C] disabled:opacity-50 text-white font-bold pl-6 pr-2.5 py-2 rounded-full text-sm transition duration-150 inline-flex items-center gap-3 min-h-[44px] shadow-xs cursor-pointer whitespace-nowrap shrink-0"
                                id={`btn-enroll-${course.id}`}
                              >
                                <span>ลงทะเบียนเข้าร่วมอบรม</span>
                                <span className="w-7 h-7 rounded-full bg-[#7C3AED] text-white flex items-center justify-center shrink-0">
                                  <ArrowRight className="h-3.5 w-3.5" />
                                </span>
                              </button>
                            )}
                          </>
                        )}
                      </div>
                    </div>
                  </article>
                );
              })
            )}
          </div>
        </div>
      ) : (
        /* REGISTRATIONS TAB - รายการลงทะเบียนของฉัน */
        <div className="space-y-6">
          {/* 2-Card Summary Strip: Attending vs Declined */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4" id="registrations-summary-stats">
            <div className="bg-white border border-[#E9E4F5] border-b-2 border-b-[#FDBA74] rounded-3xl p-5 flex items-center justify-between shadow-xs">
              <div>
                <p className="text-[11px] font-bold text-[#6D28D9] uppercase tracking-widest">ลงทะเบียนเข้าร่วมอบรม</p>
                <h4 className="text-2xl font-extrabold text-[#2E1F47] mt-1 tabular-nums">{attendingRegistrations.length} หลักสูตร</h4>
              </div>
              <div className="w-11 h-11 rounded-full bg-[#EDE9FE] text-[#6D28D9] flex items-center justify-center shrink-0">
                <CheckCircle2 className="h-5 w-5" />
              </div>
            </div>
            <div className="bg-white border border-[#E9E4F5] border-b-2 border-b-rose-300 rounded-3xl p-5 flex items-center justify-between shadow-xs">
              <div>
                <p className="text-[11px] font-bold text-rose-700 uppercase tracking-widest">แจ้งไม่สามารถเข้าร่วม</p>
                <h4 className="text-2xl font-extrabold text-[#2E1F47] mt-1 tabular-nums">{declinedRegistrations.length} หลักสูตร</h4>
              </div>
              <div className="w-11 h-11 rounded-full bg-rose-50 text-rose-600 flex items-center justify-center shrink-0">
                <XCircle className="h-5 w-5" />
              </div>
            </div>
          </div>

          <div className="bg-white border border-[#E9E4F5] rounded-3xl p-6 shadow-sm overflow-hidden" id="training-history-table">
            <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 mb-6">
              <div>
                <div className="flex items-center gap-2">
                  <span className="inline-block w-4 h-0.5 bg-[#FB923C] rounded-full" aria-hidden="true" />
                  <span className="text-[10px] font-bold uppercase tracking-widest text-[#EA580C]">MY REGISTRATIONS</span>
                </div>
                <h2 className="text-xl font-extrabold text-[#2E1F47] flex items-center gap-2 mt-0.5">
                  <span>รายชื่อหลักสูตรที่คุณตอบรับและลงทะเบียน</span>
                </h2>
                <p className="text-xs text-[#64748B] mt-0.5">ตรวจสอบสถานะการเข้าร่วม เหตุผลที่ไม่สามารถเข้าร่วม พิมพ์ใบวุฒิบัตร หรือดูอีเมลยืนยันได้ที่นี่</p>
              </div>
              <div className="relative w-full sm:w-80">
                <Search className="absolute left-4 top-1/2 -translate-y-1/2 h-4 w-4 text-[#8B5CF6]" />
                <input
                  type="text"
                  placeholder="ค้นหาชื่อโครงการที่ลงทะเบียน..."
                  value={searchQueryRegs}
                  onChange={(e) => setSearchQueryRegs(e.target.value)}
                  className="w-full bg-[#F8F7FC] border border-[#DDD6FE] text-[#2E1F47] pl-10 pr-4 py-2.5 rounded-full text-xs focus:ring-2 focus:ring-[#7C3AED]/15 focus:border-[#7C3AED] focus:outline-none transition-all"
                />
              </div>
            </div>

            {validRegistrations.length === 0 ? (
              <div className="text-center py-16 text-[#64748B] border border-dashed border-[#DDD6FE] rounded-2xl bg-[#F8F7FC]">
                ท่านยังไม่มีประวัติการลงทะเบียนอบรมสัมมนาในระบบ หากต้องการสำรองที่นั่งกรุณากดแท็บ "หลักสูตรการอบรมทั้งหมด" ด้านบน
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left text-sm text-[#475569]">
                  <thead>
                    <tr className="border-b border-[#E9E4F5] text-[#6D28D9] uppercase text-[11px] tracking-wider">
                      <th className="py-3 px-4 font-bold pb-4">ชื่อหลักสูตรอบรม</th>
                      <th className="py-3 px-4 font-bold pb-4">วิทยากร</th>
                      <th className="py-3 px-4 font-bold pb-4">วัน-เวลา / สถานที่</th>
                      <th className="py-3 px-4 font-bold pb-4 text-center">สถานะการเข้าร่วม</th>
                      <th className="py-3 px-4 font-bold pb-4 text-center">เอกสาร / การจัดการ</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E9E4F5]/80">
                    {validRegistrations
                      .filter(reg => {
                        const course = courses.find(c => c.id === reg.courseId);
                        if (!course) return false;
                        return course.title.toLowerCase().includes(searchQueryRegs.toLowerCase()) || 
                               course.speaker.toLowerCase().includes(searchQueryRegs.toLowerCase());
                      })
                      .map(reg => {
                        const matchedCourse = courses.find(c => c.id === reg.courseId);
                        const rowAttending = isAttendingRegistration(reg);
                        const rowCourseClosed = matchedCourse?.registrationCloseTime
                          ? new Date() > new Date(matchedCourse.registrationCloseTime)
                          : false;
                        const rowCourseFull = matchedCourse?.maxSeats
                          ? (matchedCourse.registeredCount || 0) >= matchedCourse.maxSeats
                          : false;

                        return (
                          <tr key={reg.id} className="hover:bg-[#FAF8F5] transition duration-150">
                            <td className="py-3.5 px-4 font-bold text-[#2E1F47] max-w-sm whitespace-pre-line break-words">
                              {formatNoBreakHyphens(matchedCourse?.title || reg.courseId)}
                              <div className="flex flex-wrap gap-2 items-center mt-1.5">
                                <p className="text-[10px] text-[#5B21B6] font-bold uppercase tracking-wide bg-[#F5F3FF] border border-[#DDD6FE] px-2 py-0.5 rounded-full w-fit tabular-nums">
                                  ID: {reg.courseId}
                                </p>
                                {rowAttending && (
                                  <button
                                    onClick={() => setPreviewRegId(reg.id)}
                                    className="text-[11px] text-[#EA580C] hover:text-[#C2410C] hover:underline font-bold cursor-pointer"
                                    title="ดูอีเมลยืนยันการลงทะเบียน"
                                  >
                                    ดูอีเมลยืนยันการลงทะเบียน
                                  </button>
                                )}
                              </div>
                            </td>
                            <td className="py-3.5 px-4 font-semibold text-[#475569]">
                              {matchedCourse?.speaker || '-'}
                            </td>
                            <td className="py-3.5 px-4 text-xs text-[#475569] tabular-nums space-y-0.5">
                              <div className="font-bold text-[#2E1F47]">
                                {formatThaiDateRange(matchedCourse?.date, matchedCourse?.endDate)}
                                {matchedCourse?.time ? ` (${matchedCourse.time} น.)` : ''}
                              </div>
                              <div className="text-[#64748B]">
                                <span className="whitespace-pre-wrap break-words">{formatNoBreakHyphens(matchedCourse?.location || '-')}</span>
                                {matchedCourse?.hours && matchedCourse.hours > 0 ? ` · ${matchedCourse.hours} ชม.` : ''}
                              </div>
                            </td>
                            <td className="py-3.5 px-4 text-center">
                              {rowAttending ? (
                                <span className="inline-flex items-center gap-1.5 bg-emerald-50 text-emerald-700 text-xs font-bold px-3 py-1.5 border border-emerald-200 rounded-full whitespace-nowrap">
                                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                                  ลงทะเบียนสำเร็จ
                                </span>
                              ) : (
                                <div className="inline-flex flex-col items-center gap-1 max-w-xs">
                                  <span className="inline-flex items-center gap-1.5 bg-rose-50 text-rose-700 text-xs font-bold px-3 py-1.5 border border-rose-200 rounded-full whitespace-nowrap">
                                    <XCircle className="h-3.5 w-3.5 text-rose-600" />
                                    ไม่สามารถเข้าร่วมได้
                                  </span>
                                  {reg.declineReason && (
                                    <span className="text-[11px] font-medium text-rose-700 break-words leading-snug">
                                      เหตุผล: {reg.declineReason}
                                    </span>
                                  )}
                                </div>
                              )}
                            </td>
                            <td className="py-3.5 px-4 text-center font-bold text-xs">
                              <div className="flex flex-wrap items-center justify-center gap-2">
                                {rowAttending ? (
                                  <>
                                    {matchedCourse?.hasCertificate === true && (
                                      <button
                                        type="button"
                                        onClick={() => setShowCertCourse(matchedCourse)}
                                        className="px-3.5 py-1.5 bg-[#7C3AED] hover:bg-[#6D28D9] text-white rounded-full text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition whitespace-nowrap"
                                      >
                                        <Award className="h-3.5 w-3.5 text-[#FDBA74]" />
                                        <span>พิมพ์วุฒิบัตร</span>
                                      </button>
                                    )}
                                    {matchedCourse && (
                                      <button
                                        type="button"
                                        onClick={() => setCancelTarget({ course: matchedCourse, registration: reg })}
                                        disabled={submitting}
                                        className="px-3 py-1.5 bg-white border border-rose-200 text-rose-700 hover:bg-rose-50 rounded-full text-xs font-bold cursor-pointer transition whitespace-nowrap disabled:opacity-50"
                                      >
                                        ยกเลิก
                                      </button>
                                    )}
                                  </>
                                ) : (
                                  <>
                                    {matchedCourse && (
                                      <button
                                        type="button"
                                        onClick={() => handleOpenDeclineModal(matchedCourse, reg)}
                                        disabled={submitting}
                                        className="px-3.5 py-1.5 bg-white border border-rose-200 text-rose-700 hover:bg-rose-50 rounded-full text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition whitespace-nowrap disabled:opacity-50"
                                      >
                                        <Edit className="h-3.5 w-3.5" />
                                        <span>แก้ไขเหตุผล</span>
                                      </button>
                                    )}
                                    {matchedCourse && !rowCourseClosed && !rowCourseFull && (
                                      <button
                                        type="button"
                                        onClick={() => handleEnrollClick(matchedCourse)}
                                        disabled={submitting}
                                        className="px-3.5 py-1.5 bg-[#EA580C] hover:bg-[#C2410C] text-white rounded-full text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition whitespace-nowrap disabled:opacity-50"
                                      >
                                        <span>ลงทะเบียนเข้าร่วม</span>
                                      </button>
                                    )}
                                  </>
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* CERTIFICATE MODAL */}
      {(() => {
        const activeCertCourse = showCertCourse
          ? courses.find((c) => c.id === showCertCourse.id) ?? showCertCourse
          : null;
        if (!activeCertCourse || activeCertCourse?.hasCertificate !== true) return null;
        return (
        <div className="fixed inset-0 z-50 bg-[#2E1F47]/65 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-2xl w-full p-8 shadow-2xl border border-[#DDD6FE] border-b-4 border-b-[#FB923C] relative overflow-hidden flex flex-col items-center">
            
            {/* Subtle structural border frame */}
            <div className="absolute inset-4 border border-double border-[#C4B5FD] bg-[#FAF8F5]/55 rounded-2xl pointer-events-none"></div>

            {/* Close Button */}
            <button
              onClick={() => setShowCertCourse(null)}
              className="absolute top-6 right-6 p-2 text-[#64748B] hover:text-[#2E1F47] bg-[#F5F3FF] rounded-full transition z-10 cursor-pointer"
            >
              <X className="h-5 w-5" />
            </button>

            {/* Certificate Header Banner */}
            <div className="text-center space-y-2 mt-4 z-10">
              <span className="text-[11px] font-extrabold tracking-widest text-[#EA580C] block uppercase">BANGKOK UNIVERSITY ACHIEVEMENT ACCREDITATION</span>
              <h3 className="font-extrabold text-2xl text-[#2E1F47] tracking-tight">ใบประกาศนียบัตรการเข้าร่วมอบรมพัฒนาบุคลากร</h3>
              <p className="text-[11px] text-[#64748B] font-medium">สำนักมาตรฐานคุณภาพการศึกษา มหาวิทยาลัยกรุงเทพ (BU-QA)</p>
            </div>

            {/* Seal / Icon */}
            <div className="my-6 z-10 flex flex-col items-center">
              <div className="bg-[#EDE9FE] border border-[#DDD6FE] p-4 rounded-full flex items-center justify-center shadow-xs">
                <Award className="h-10 w-10 text-[#6D28D9] stroke-[1.75]" />
              </div>
            </div>

            {/* Recipient Text Body */}
            <div className="text-center space-y-6 max-w-lg z-10">
              <div className="space-y-1">
                <span className="text-xs text-[#64748B] block">ใบสำคัญฉบับนี้ขอรับรองว่า</span>
                <span className="text-2xl font-extrabold text-[#2E1F47] border-b-2 border-[#FB923C] pb-1.5 px-6 inline-block tracking-tight">
                  {profileName || userName}
                </span>
                <span className="text-xs text-[#64748B] block pt-1">สังกัดหน่วยงาน: {department || "บุคลากร"}</span>
              </div>

              <div className="space-y-2 text-sm text-[#475569] leading-relaxed font-semibold">
                <p>ได้ลงทะเบียนเข้าร่วมโครงการอบรมพัฒนาศักยภาพบุคลากรในหลักสูตร</p>
                <div className="bg-white border border-[#E9E4F5] p-4 rounded-2xl shadow-xs">
                  <p className="text-[#EA580C] text-[11px] font-extrabold uppercase tracking-wider">หลักสูตรสัมมนาวิชาชีพ:</p>
                  <p className="text-[#2E1F47] font-extrabold text-base mt-1 tracking-tight leading-snug whitespace-pre-line break-words">
                    {formatNoBreakHyphens(activeCertCourse.title)}
                  </p>
                  <p className="text-[11px] text-[#64748B] font-medium mt-1">
                    วิทยากรผู้บรรยาย: <strong className="text-[#2E1F47]">{activeCertCourse.speaker}</strong>
                    {activeCertCourse.hours && activeCertCourse.hours > 0 ? ` · จำนวน ${activeCertCourse.hours} ชั่วโมง` : ''}
                  </p>
                </div>
              </div>

              <p className="text-xs text-[#64748B] pt-2 font-medium tabular-nums">
                จัดขึ้นวันที่ {formatThaiDateRange(activeCertCourse.date, activeCertCourse.endDate)} ณ Bangkok University
              </p>
            </div>

            {/* Footer signatures and seal stamp */}
            <div className="grid grid-cols-2 gap-12 sm:gap-20 border-t border-[#E9E4F5] pt-8 mt-8 w-full text-center text-xs text-[#64748B] z-10">
              <div className="space-y-1">
                <div className="h-6 flex items-center justify-center">
                  <span className="font-mono text-xs italic text-[#94A3B8] select-none">BU-DIGITAL-SIGN</span>
                </div>
                <p className="font-bold text-[#2E1F47]">สำนักมาตรฐานคุณภาพการศึกษา</p>
                <p className="text-[10px] text-[#94A3B8]">Bangkok University</p>
              </div>

              <div className="space-y-1">
                <div className="h-6 flex items-center justify-center">
                  <span className="font-bold text-[#9A3412] text-[10px] border border-[#FED7AA] px-2.5 py-0.5 rounded-full select-none bg-[#FFF4EC] uppercase tracking-wider">CERTIFIED</span>
                </div>
                <p className="font-bold text-[#2E1F47]">วิทยากรเจ้าของโครงการ</p>
                <p className="text-[10px] text-[#94A3B8]">{activeCertCourse.speaker}</p>
              </div>
            </div>

            {/* Print trigger button */}
            <button
              onClick={() => {
                window.print();
              }}
              className="mt-8 bg-[#EA580C] hover:bg-[#C2410C] text-white font-bold py-2.5 pl-5 pr-2.5 rounded-full text-xs transition duration-150 flex items-center gap-3 z-10 cursor-pointer shadow-sm"
            >
              <span>พิมพ์ใบประกาศนียบัตร (Print or PDF)</span>
              <span className="w-7 h-7 rounded-full bg-[#7C3AED] text-white flex items-center justify-center">
                <ArrowRight className="h-3.5 w-3.5" />
              </span>
            </button>
          </div>
        </div>
        );
      })()}

      {/* REGISTRATION EMAIL CONFIRMATION MODAL */}
      {previewRegId && (
        (() => {
          const reg = validRegistrations.find(r => r.id === previewRegId);
          const course = reg ? courses.find(c => c.id === reg.courseId) : null;
          if (!reg || !course) return null;
          
          return (
            <div className="fixed inset-0 z-50 bg-[#2E1F47]/55 backdrop-blur-xs flex items-center justify-center p-4">
              <div className="bg-white rounded-3xl max-w-2xl w-full max-h-[90vh] overflow-y-auto shadow-2xl border border-[#DDD6FE] relative flex flex-col" id="email-confirmation-modal">
                {/* Header */}
                <div className="p-6 border-b border-[#E9E4F5] border-b-2 border-b-[#FDBA74] flex items-center justify-between sticky top-0 bg-gradient-to-r from-[#F5F3FF] to-[#FFF4EC] text-[#2E1F47] z-10">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 bg-[#7C3AED] rounded-full text-white flex items-center justify-center shrink-0">
                      <Mail className="h-5 w-5" />
                    </div>
                    <div>
                      <h3 className="font-extrabold text-[#2E1F47] text-sm">การแจ้งเตือนยืนยันการลงทะเบียนเข้าอบรม (Email Notification)</h3>
                      <p className="text-[10px] font-bold text-[#EA580C] uppercase tracking-wider">Automated Notification System</p>
                    </div>
                  </div>
                  
                  <button
                    onClick={() => {
                      setPreviewRegId(null);
                      setResendSuccess(false);
                      setResendError(null);
                    }}
                    className="p-2 text-[#64748B] hover:text-[#2E1F47] hover:bg-white rounded-full transition cursor-pointer"
                    id="btn-close-email-modal-top"
                  >
                    <X className="h-5 w-5" />
                  </button>
                </div>

                <div className="p-6 space-y-6">
                  {/* Alert banner summarizing the result */}
                  <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-4 flex gap-3 text-emerald-900" id="email-alert-banner">
                    <CheckCircle2 className="h-5 w-5 text-emerald-600 flex-shrink-0 mt-0.5" />
                    <div className="text-xs">
                      <p className="font-bold">ดำเนินการสำรองสิทธิ์เข้าอบรมเสร็จสิ้น</p>
                      <p className="font-medium text-emerald-700 mt-1">
                        ระบบได้ยืนยันสิทธิ์และทำการลงทะเบียนเข้าร่วมอบรมหลักสูตรนี้เรียบร้อยแล้ว
                        {gasUrl 
                          ? " พร้อมส่งอีเมลตอบรับอัตโนมัติและส่งคำเชิญลง Google Calendar ไปยังบัญชีของท่าน"
                          : " และได้แสดงรายละเอียดข้อความยืนยันในกล่องด้านล่างนี้"
                        }
                      </p>
                    </div>
                  </div>

                  {/* Gmail Container Replica */}
                  <div className="border border-[#E9E4F5] rounded-2xl overflow-hidden shadow-xs bg-[#FAF8F5]" id="gmail-container-replica">
                    {/* Header Controls */}
                    <div className="bg-[#EDE9FE] px-4 py-2.5 text-[10px] text-[#5B21B6] font-mono font-bold flex justify-between border-b border-[#DDD6FE]">
                      <span>INCOMING EMAIL PREVIEW</span>
                      <span className="text-[#EA580C]">BU TRAINING SYSTEM</span>
                    </div>

                    {/* Email Meta */}
                    <div className="p-4 bg-white border-b border-[#E9E4F5] space-y-2">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1">
                        <h4 className="text-xs font-extrabold text-[#2E1F47] leading-snug whitespace-pre-line break-words">
                          <span className="font-mono text-[#94A3B8] mr-1.5">[Subject]</span> 
                          ยืนยันการลงทะเบียน: {formatNoBreakHyphens(course.title)}
                        </h4>
                        <span className="text-[10px] font-mono text-[#64748B] bg-[#F8F7FC] border border-[#E9E4F5] px-2 py-0.5 rounded-full font-bold w-fit sm:self-start tabular-nums">
                          {new Date(reg.registeredAt).toLocaleString('th-TH')}
                        </span>
                      </div>

                      <div className="text-[11px] text-[#64748B] font-medium space-y-1">
                        <p><strong>จาก:</strong> <span className="text-[#2E1F47] font-semibold">BU Training System &lt;noreply-training@bu.ac.th&gt;</span></p>
                        <p><strong>ถึง:</strong> <span className="text-[#2E1F47] font-semibold">{userName} &lt;{userEmail}&gt;</span></p>
                      </div>
                    </div>

                    {/* Email Core Body Content */}
                    <div className="p-4 md:p-6 bg-white">
                      <div className="font-sans text-xs text-[#475569] space-y-4 max-w-xl mx-auto border border-[#E9E4F5] rounded-2xl p-5 shadow-xs">
                        <div className="flex items-center gap-2 border-b border-[#E9E4F5] pb-3">
                          <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                          <h2 className="text-sm font-extrabold text-[#2E1F47]">ลงทะเบียนเข้าร่วมอบรมสำเร็จเรียบร้อยแล้ว</h2>
                        </div>
                        <p className="font-medium text-[#475569]">สวัสดีคุณ <strong className="text-[#2E1F47] font-extrabold">{userName}</strong>,</p>
                        <p className="font-medium text-[#475569]">ท่านได้ลงทะเบียนเข้าร่วมอบรมหลักสูตรดังกล่าวเรียบร้อยแล้ว รายละเอียดการจัดกิจกรรมมีดังนี้:</p>
                        
                        <div className="border border-[#E9E4F5] rounded-xl overflow-hidden shadow-xs bg-[#FAF8F5] my-4">
                          <table className="w-full border-collapse text-xs">
                            <tbody>
                              <tr className="border-b border-[#E9E4F5] bg-white">
                                <td className="p-2.5 font-bold text-[#2E1F47] w-1/3">หลักสูตร</td>
                                <td className="p-2.5 font-medium text-[#2E1F47] whitespace-pre-line break-words">{formatNoBreakHyphens(course.title)}</td>
                              </tr>
                              <tr className="border-b border-[#E9E4F5]">
                                <td className="p-2.5 font-bold text-[#2E1F47]">วันที่จัดกิจกรรม</td>
                                <td className="p-2.5 font-medium text-[#2E1F47] tabular-nums">{formatThaiDateRange(course.date, course.endDate)}</td>
                              </tr>
                              <tr className="border-b border-[#E9E4F5] bg-white">
                                <td className="p-2.5 font-bold text-[#2E1F47]">เวลาจัดอบรม</td>
                                <td className="p-2.5 font-medium text-[#2E1F47] tabular-nums">{course.time} น.</td>
                              </tr>
                              <tr className="border-b border-[#E9E4F5]">
                                <td className="p-2.5 font-bold text-[#2E1F47]">สถานที่</td>
                                <td className="p-2.5 font-medium text-[#2E1F47] whitespace-pre-wrap break-words">{formatNoBreakHyphens(course.location)}</td>
                              </tr>
                              <tr className="bg-white">
                                <td className="p-2.5 font-bold text-[#2E1F47]">วิทยากรผู้บรรยาย</td>
                                <td className="p-2.5 font-medium text-[#2E1F47]">{course.speaker}</td>
                              </tr>
                            </tbody>
                          </table>
                        </div>

                        <p className="text-[11px] text-[#64748B] leading-relaxed">
                          ระบบได้ส่งคำเชิญลง Google Calendar สำหรับกิจกรรมสัมมนานี้ไปยังปฏิทินของท่านเรียบร้อยแล้ว กรุณากดยืนยันมีส่วนร่วมในคำเชิญที่ได้รับเพื่อบันทึกลงปฏิทินส่วนตัวของท่านโดยอัตโนมัติ
                        </p>
                        
                        <div className="border-t border-[#E9E4F5] pt-3 mt-4 text-[10px] text-[#94A3B8] font-medium">
                          อีเมลนี้เป็นการตอบรับอัตโนมัติจาก BU Training Management System มหาวิทยาลัยกรุงเทพ
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Manual trigger to resend email */}
                  {gasUrl && (
                    <div className="flex flex-col sm:flex-row items-center justify-between gap-3 bg-[#FAF8F5] border border-[#E9E4F5] rounded-2xl p-4" id="resend-email-bar">
                      <div className="text-left text-xs">
                        <p className="font-bold text-[#2E1F47]">ต้องการส่งอีเมลหรือคำเชิญเข้าปฏิทิน Google อีกครั้ง?</p>
                        <p className="text-[#64748B] font-medium mt-0.5">ท่านสามารถกดส่งเมลยืนยันซ้ำไปยังกล่องข้อความ {userEmail} ได้ตลอดเวลา</p>
                      </div>
                      
                      <button
                        onClick={async () => {
                          setResendingEmail(true);
                          setResendError(null);
                          setResendSuccess(false);
                          
                          const emailPayload = formatEmailPayload('register', course, userName, userEmail);

                          try {
                            await sendGasWebhook(gasUrl, emailPayload);
                            setResendSuccess(true);
                          } catch (err: any) {
                            console.error(err);
                            setResendError(err.message || 'ตรวจพบข้อผิดพลาดขณะส่งอีเมลซ้ำ');
                          } finally {
                            setResendingEmail(false);
                          }
                        }}
                        disabled={resendingEmail}
                        className="w-full sm:w-auto pl-4 pr-2 py-2 bg-[#EA580C] hover:bg-[#C2410C] font-bold text-white text-xs rounded-full flex items-center justify-center gap-2 shadow-xs transition duration-150 disabled:opacity-50 min-h-[42px] cursor-pointer shrink-0"
                        id="btn-resend-email"
                      >
                        {resendingEmail ? (
                          <>
                            <span className="h-3.5 w-3.5 border-2 border-white/30 border-t-white rounded-full animate-spin"></span>
                            <span>กำลังจัดส่ง...</span>
                          </>
                        ) : resendSuccess ? (
                          <>
                            <Check className="h-4 w-4" />
                            <span>จัดส่งสำเร็จแล้ว!</span>
                          </>
                        ) : (
                          <>
                            <Send className="h-3.5 w-3.5" />
                            <span>ส่งเมลแจ้งเตือนซ้ำ</span>
                            <span className="w-6 h-6 rounded-full bg-[#7C3AED] text-white flex items-center justify-center">
                              <ArrowRight className="h-3 w-3" />
                            </span>
                          </>
                        )}
                      </button>
                    </div>
                  )}

                  {resendError && (
                    <div className="bg-rose-50 border border-rose-200 rounded-2xl p-3 text-rose-800 text-xs flex gap-2" id="resend-email-error">
                      <AlertCircle className="h-4 w-4 text-rose-600 flex-shrink-0 mt-0.5" />
                      <span>{resendError}</span>
                    </div>
                  )}
                </div>

                {/* Footer */}
                <div className="p-4 border-t border-[#E9E4F5] flex justify-end gap-2 bg-[#FAF8F5] sticky bottom-0 rounded-b-3xl">
                  <button
                    onClick={() => {
                      setPreviewRegId(null);
                      setResendSuccess(false);
                      setResendError(null);
                    }}
                    className="px-6 py-2.5 bg-[#7C3AED] hover:bg-[#6D28D9] text-white rounded-full text-xs font-bold shadow-sm transition cursor-pointer min-h-[42px]"
                    id="btn-close-email-modal-bottom"
                  >
                    ปิดหน้าต่างนี้
                  </button>
                </div>
              </div>
            </div>
          );
        })()
      )}

      {/* Full Poster Lightbox Modal */}
      {selectedPosterModal && (
        <div 
          className="fixed inset-0 z-50 bg-[#2E1F47]/65 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setSelectedPosterModal(null)}
          id="modal-poster-lightbox"
        >
          <div 
            className="relative max-w-2xl max-h-[92vh] bg-white rounded-3xl overflow-hidden shadow-2xl border border-[#DDD6FE] flex flex-col w-full"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between p-4 border-b border-[#E9E4F5] bg-white sticky top-0 z-10">
              <h4 className="text-xs sm:text-sm font-bold text-[#2E1F47] truncate pr-4">
                ภาพโปสเตอร์ประชาสัมพันธ์: {selectedPosterModal.title}
              </h4>
              <button
                type="button"
                onClick={() => setSelectedPosterModal(null)}
                className="p-2 rounded-full bg-[#F5F3FF] hover:bg-[#EDE9FE] text-[#2E1F47] transition cursor-pointer"
                id="btn-close-poster-lightbox"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="overflow-auto p-3 bg-[#FAF8F5] flex items-center justify-center max-h-[calc(92vh-60px)]">
              <img 
                src={selectedPosterModal.url} 
                alt={selectedPosterModal.title}
                className="max-h-[84vh] w-auto max-w-full rounded-2xl object-contain shadow-md"
                referrerPolicy="no-referrer"
              />
            </div>
          </div>
        </div>
      )}

      {/* Cancel Registration Confirmation Modal */}
      {cancelTarget && (
        <div
          className="fixed inset-0 z-50 bg-[#2E1F47]/60 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => !submitting && setCancelTarget(null)}
          id="modal-cancel-registration"
        >
          <div
            className="bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl border border-[#DDD6FE] space-y-5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start gap-3.5">
              <div className="w-11 h-11 rounded-full bg-rose-50 border border-rose-200 text-rose-600 flex items-center justify-center shrink-0">
                <AlertTriangle className="h-5 w-5" />
              </div>
              <div className="space-y-1">
                <h3 className="text-base font-extrabold text-[#2E1F47]">
                  ยืนยันการยกเลิกการลงทะเบียน
                </h3>
                <p className="text-xs sm:text-sm text-[#475569] leading-relaxed">
                  คุณต้องการยกเลิกการลงทะเบียนหลักสูตร{' '}
                  <strong className="text-[#2E1F47]">"{cancelTarget.course.title}"</strong> ใช่หรือไม่?
                </p>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-[#E9E4F5]">
              <button
                type="button"
                disabled={submitting}
                onClick={() => setCancelTarget(null)}
                className="px-5 py-2.5 rounded-full text-xs sm:text-sm font-bold border border-[#E9E4F5] bg-white hover:bg-[#F5F3FF] text-[#2E1F47] transition cursor-pointer min-h-[42px]"
                id="btn-dismiss-cancel-modal"
              >
                เก็บสิทธิ์ไว้
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={() => handleCancelRegistration(cancelTarget.course, cancelTarget.registration)}
                className="px-5 py-2.5 rounded-full text-xs sm:text-sm font-bold bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white transition cursor-pointer min-h-[42px]"
                id="btn-confirm-cancel-registration"
              >
                {submitting ? 'กำลังดำเนินการ...' : 'ยืนยันยกเลิกการลงทะเบียน'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Pre-Registration Notice & Questions Modal */}
      {preRegModalCourse && (
        <div
          className="fixed inset-0 z-50 bg-[#2E1F47]/65 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => !submitting && setPreRegModalCourse(null)}
          id="modal-pre-registration"
        >
          <div
            className="bg-white rounded-3xl max-w-xl w-full max-h-[90vh] overflow-hidden shadow-2xl border border-[#DDD6FE] flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div className="p-6 bg-[#F5F3FF] border-b border-[#DDD6FE] flex justify-between items-start gap-3 shrink-0">
              <div className="space-y-1 min-w-0">
                <h3 className="text-base sm:text-lg font-extrabold text-[#2E1F47] leading-snug">
                  ลงทะเบียน
                </h3>
                <p className="text-xs sm:text-sm text-[#4C3575] font-semibold leading-relaxed whitespace-pre-line break-words">
                  {formatNoBreakHyphens(preRegModalCourse.title)}
                </p>
              </div>
              <button
                type="button"
                disabled={submitting}
                onClick={() => setPreRegModalCourse(null)}
                className="text-[#64748B] hover:text-[#2E1F47] p-2 rounded-full hover:bg-white transition cursor-pointer shrink-0"
                aria-label="ปิดหน้าต่าง"
                id="btn-close-prereg-modal"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Scrollable Body */}
            <div className="p-6 space-y-5 overflow-y-auto flex-1">
              {/* Notice Section */}
              {preRegModalCourse.preRegistrationNotice?.trim() && (
                <div className="bg-[#FFF7ED] border border-[#FED7AA] rounded-2xl p-4">
                  <p className="text-xs sm:text-sm text-[#431407] whitespace-pre-line leading-relaxed font-medium">
                    {preRegModalCourse.preRegistrationNotice.trim()}
                  </p>
                </div>
              )}

              {/* Pre-Questions */}
              {preRegModalCourse.preQuestions && preRegModalCourse.preQuestions.length > 0 && (
                <div className="space-y-4">
                  <div className="text-xs font-extrabold text-[#2E1F47] flex items-center justify-between">
                    <span>คำถามเพิ่มเติมก่อนการลงทะเบียน ({preRegModalCourse.preQuestions.length} ข้อ)</span>
                    <span className="text-[11px] font-medium text-[#64748B]">เครื่องหมาย <span className="text-rose-600 font-bold">*</span> คือข้อที่บังคับตอบ</span>
                  </div>

                  {preRegModalCourse.preQuestions.map((q, idx) => {
                    const rawValue = preAnswers[q.id] || '';
                    const isTextQuestion = q.type === 'text' || q.type === 'textarea';
                    const isRequiredText = Boolean(q.required && isTextQuestion);
                    const hasTrimmedInput = rawValue.trim().length > 0;
                    // Validate required text fields AND any non-empty optional text fields against gibberish
                    const shouldValidateText = isTextQuestion && (isRequiredText || hasTrimmedInput);
                    const validation = shouldValidateText ? validatePreAnswer(rawValue) : { isValid: true };
                    const hasInteracted = rawValue.length > 0 || Boolean(preAnswerTouched[q.id]);
                    const showError = shouldValidateText && hasInteracted && !validation.isValid;
                    const showValid = shouldValidateText && validation.isValid;

                    const inputBorderClass = showError
                      ? 'border-red-500 ring-1 ring-red-500/20 focus:border-red-500'
                      : showValid
                      ? 'border-emerald-500 focus:border-emerald-500'
                      : 'border-[#DDD6FE] focus:border-[#7C3AED]';

                    return (
                      <div key={q.id} className="space-y-1.5 bg-[#FAF8F5] border border-[#E9E4F5] rounded-2xl p-4">
                        <label className="block text-xs sm:text-sm font-bold text-[#2E1F47]">
                          <span>{idx + 1}. {q.question}</span>
                          {q.required && <span className="text-rose-600 ml-1">*</span>}
                        </label>

                        {q.type === 'text' && (
                          <input
                            ref={(el) => {
                              preRegInputRefs.current[q.id] = el;
                            }}
                            type="text"
                            value={rawValue}
                            onChange={(e) => {
                              setPreAnswers(prev => ({ ...prev, [q.id]: e.target.value }));
                              if (!preAnswerTouched[q.id]) {
                                setPreAnswerTouched(prev => ({ ...prev, [q.id]: true }));
                              }
                            }}
                            onBlur={() => setPreAnswerTouched(prev => ({ ...prev, [q.id]: true }))}
                            placeholder="พิมพ์รายละเอียดคำตอบของท่าน..."
                            aria-invalid={showError}
                            className={`w-full bg-white border px-3.5 py-2.5 rounded-xl text-xs sm:text-sm text-[#2E1F47] focus:outline-none min-h-[42px] transition ${inputBorderClass}`}
                            id={`prereg-input-${q.id}`}
                          />
                        )}

                        {q.type === 'textarea' && (
                          <textarea
                            ref={(el) => {
                              preRegInputRefs.current[q.id] = el;
                            }}
                            rows={3}
                            value={rawValue}
                            onChange={(e) => {
                              setPreAnswers(prev => ({ ...prev, [q.id]: e.target.value }));
                              if (!preAnswerTouched[q.id]) {
                                setPreAnswerTouched(prev => ({ ...prev, [q.id]: true }));
                              }
                            }}
                            onBlur={() => setPreAnswerTouched(prev => ({ ...prev, [q.id]: true }))}
                            placeholder="พิมพ์รายละเอียดคำตอบของท่าน..."
                            aria-invalid={showError}
                            className={`w-full bg-white border px-3.5 py-2.5 rounded-xl text-xs sm:text-sm text-[#2E1F47] focus:outline-none transition ${inputBorderClass}`}
                            id={`prereg-textarea-${q.id}`}
                          />
                        )}

                        {q.type === 'select' && (
                          <select
                            ref={(el) => {
                              preRegInputRefs.current[q.id] = el;
                            }}
                            value={rawValue}
                            onChange={(e) => setPreAnswers(prev => ({ ...prev, [q.id]: e.target.value }))}
                            className="w-full bg-white border border-[#DDD6FE] px-3.5 py-2.5 rounded-xl text-xs sm:text-sm text-[#2E1F47] focus:outline-none focus:border-[#7C3AED] min-h-[42px] font-medium"
                            id={`prereg-select-${q.id}`}
                          >
                            <option value="">-- กรุณาเลือกคำตอบ --</option>
                            {(q.options || []).map((opt, optIdx) => (
                              <option key={`${q.id}-opt-${optIdx}`} value={opt}>
                                {opt}
                              </option>
                            ))}
                          </select>
                        )}

                        {showError && (
                          <p className="text-[11px] font-bold text-red-600 flex items-start gap-1.5 pt-0.5" id={`prereg-error-${q.id}`}>
                            <AlertCircle className="h-3.5 w-3.5 shrink-0 mt-0.5" />
                            <span>{validation.error}</span>
                          </p>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}

              {!isPreRegComplete && (
                <p className="text-[11px] font-semibold text-[#EA580C] flex items-center gap-1.5">
                  <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                  <span>ตรวจสอบข้อมูล ให้ครบถ้วนและถูกต้องก่อนกดลงทะเบียน</span>
                </p>
              )}
            </div>

            {/* Footer */}
            <div className="p-5 bg-[#FAF8F5] border-t border-[#E9E4F5] flex items-center justify-end gap-3 shrink-0">
              <button
                type="button"
                disabled={submitting}
                onClick={() => setPreRegModalCourse(null)}
                className="px-5 py-2.5 rounded-full text-xs sm:text-sm font-bold border border-[#DDD6FE] bg-white hover:bg-[#F5F3FF] text-[#2E1F47] transition cursor-pointer min-h-[42px]"
                id="btn-cancel-prereg-modal"
              >
                ยกเลิก
              </button>
              <button
                type="button"
                disabled={!isPreRegComplete || submitting}
                onClick={() =>
                  handleRegister(preRegModalCourse, {
                    preAnswers,
                  })
                }
                className="pl-6 pr-2.5 py-2 rounded-full text-xs sm:text-sm font-bold bg-[#EA580C] hover:bg-[#C2410C] text-white transition inline-flex items-center gap-2.5 min-h-[42px] shadow-sm cursor-pointer disabled:bg-slate-200 disabled:text-slate-400 disabled:shadow-none disabled:cursor-not-allowed"
                id="btn-confirm-prereg-submit"
              >
                <span>{submitting ? 'กำลังดำเนินการ...' : 'ยืนยันการลงทะเบียน'}</span>
                <span className={`w-7 h-7 rounded-full flex items-center justify-center shrink-0 ${
                  !isPreRegComplete || submitting
                    ? 'bg-slate-300 text-slate-500'
                    : 'bg-[#7C3AED] text-white'
                }`}>
                  <ArrowRight className="h-3.5 w-3.5" />
                </span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Decline / Cannot Attend with Reason Modal */}
      {declineModalCourse && (() => {
        const normalizedReason = normalizePreAnswerText(declineForm.reason);
        const reasonValidation = validateDeclineReason(declineForm.reason);
        const hasInteractedReason = declineForm.reason.length > 0 || declineReasonTouched;
        const showReasonError = hasInteractedReason && !reasonValidation.isValid;
        const showReasonValid = reasonValidation.isValid;
        const isDeclineReady = Boolean(
          declineForm.personnelId.trim() &&
          declineForm.name.trim() &&
          declineForm.department.trim() &&
          reasonValidation.isValid
        );

        return (
          <div
            className="fixed inset-0 z-50 bg-[#2E1F47]/65 backdrop-blur-xs flex items-center justify-center p-4"
            onClick={() => !submitting && setDeclineModalCourse(null)}
            id="modal-decline-course"
          >
            <div
              className="bg-white rounded-3xl max-w-xl w-full max-h-[90vh] overflow-hidden shadow-2xl border border-[#DDD6FE] flex flex-col"
              onClick={(e) => e.stopPropagation()}
            >
              {/* Header */}
              <div className="p-6 bg-gradient-to-r from-[#F5F3FF] to-[#FFF4EC] border-b border-[#DDD6FE] flex justify-between items-start gap-3 shrink-0">
                <div className="space-y-1 min-w-0">
                  <span className="text-[10px] font-bold tracking-[0.14em] uppercase text-rose-600 block">
                    CANNOT ATTEND NOTIFICATION
                  </span>
                  <h3 className="text-base sm:text-lg font-extrabold text-[#2E1F47] leading-snug">
                    แจ้งไม่สามารถเข้าร่วมอบรม
                  </h3>
                  <p className="text-xs text-[#4C3575] font-medium whitespace-pre-line break-words">
                    หลักสูตร: <strong className="text-[#2E1F47]">{formatNoBreakHyphens(declineModalCourse.title)}</strong>
                  </p>
                </div>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => setDeclineModalCourse(null)}
                  className="text-[#64748B] hover:text-[#2E1F47] p-2 rounded-full hover:bg-white transition cursor-pointer shrink-0"
                  aria-label="ปิดหน้าต่าง"
                  id="btn-close-decline-modal"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              {/* Body */}
              <div className="p-6 space-y-4 overflow-y-auto flex-1">
                <div className="bg-[#FAF8F5] border border-[#E9E4F5] rounded-2xl p-3.5 text-xs text-[#475569] flex flex-wrap items-center gap-x-4 gap-y-1">
                  <span className="inline-flex items-center gap-1.5 font-semibold text-[#2E1F47] tabular-nums">
                    <Calendar className="h-3.5 w-3.5 text-[#EA580C]" />
                    {formatThaiDateRange(declineModalCourse.date, declineModalCourse.endDate)} ({declineModalCourse.time} น.)
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <MapPin className="h-3.5 w-3.5 text-[#7C3AED]" />
                    <span className="whitespace-pre-wrap break-words">{formatNoBreakHyphens(declineModalCourse.location)}</span>
                  </span>
                </div>

                {/* Participant Info */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label className="text-[11px] font-bold text-[#4C3575] block">
                      รหัสบุคลากร <span className="text-rose-600">*</span>
                    </label>
                    <input
                      type="text"
                      value={declineForm.personnelId}
                      onChange={(e) => setDeclineForm(prev => ({ ...prev, personnelId: e.target.value }))}
                      placeholder="เช่น BUQA-001"
                      className="w-full bg-white border border-[#DDD6FE] px-3.5 py-2.5 rounded-xl text-xs sm:text-sm text-[#2E1F47] font-semibold focus:outline-none focus:border-[#7C3AED]"
                      id="decline-input-personnel-id"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[11px] font-bold text-[#4C3575] block">
                      ชื่อ-นามสกุล <span className="text-rose-600">*</span>
                    </label>
                    <input
                      type="text"
                      value={declineForm.name}
                      onChange={(e) => setDeclineForm(prev => ({ ...prev, name: e.target.value }))}
                      placeholder="ชื่อ-นามสกุล"
                      className="w-full bg-white border border-[#DDD6FE] px-3.5 py-2.5 rounded-xl text-xs sm:text-sm text-[#2E1F47] font-semibold focus:outline-none focus:border-[#7C3AED]"
                      id="decline-input-name"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[11px] font-bold text-[#4C3575] block">
                      อีเมลมหาวิทยาลัย
                    </label>
                    <input
                      type="email"
                      value={declineForm.email}
                      readOnly
                      className="w-full bg-[#F8F7FC] border border-[#E9E4F5] px-3.5 py-2.5 rounded-xl text-xs sm:text-sm text-[#64748B] font-mono cursor-not-allowed"
                      id="decline-input-email"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[11px] font-bold text-[#4C3575] block">
                      หน่วยงาน / คณะ <span className="text-rose-600">*</span>
                    </label>
                    <input
                      type="text"
                      value={declineForm.department}
                      onChange={(e) => setDeclineForm(prev => ({ ...prev, department: e.target.value }))}
                      placeholder="ระบุหน่วยงานหรือคณะ"
                      className="w-full bg-white border border-[#DDD6FE] px-3.5 py-2.5 rounded-xl text-xs sm:text-sm text-[#2E1F47] font-semibold focus:outline-none focus:border-[#7C3AED]"
                      id="decline-input-department"
                    />
                  </div>
                </div>

                {/* Required Decline Reason Textarea */}
                <div className="space-y-1.5 bg-[#FAF8F5] border border-[#E9E4F5] rounded-2xl p-4">
                  <label className="block text-xs sm:text-sm font-bold text-[#2E1F47]">
                    เหตุผลที่ไม่สามารถเข้าร่วมอบรม <span className="text-rose-600">*</span>
                  </label>
                  <textarea
                    rows={4}
                    value={declineForm.reason}
                    onChange={(e) => {
                      setDeclineForm(prev => ({ ...prev, reason: e.target.value }));
                      if (!declineReasonTouched) setDeclineReasonTouched(true);
                    }}
                    onBlur={() => setDeclineReasonTouched(true)}
                    placeholder="กรุณาระบุเหตุผล เช่น ติดภารกิจสอนในวันและเวลาดังกล่าว / มีประชุมเร่งด่วนกับคณะ..."
                    className={`w-full bg-white border px-3.5 py-2.5 rounded-xl text-xs sm:text-sm text-[#2E1F47] focus:outline-none transition ${
                      showReasonError
                        ? 'border-rose-500 ring-1 ring-rose-500/20 focus:border-rose-600'
                        : showReasonValid
                        ? 'border-emerald-400 focus:border-emerald-500'
                        : 'border-[#DDD6FE] focus:border-[#7C3AED]'
                    }`}
                    id="decline-textarea-reason"
                  />
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1 pt-0.5">
                    <div className="min-h-[18px]">
                      {showReasonError ? (
                        <p className="text-[11px] font-bold text-rose-600 flex items-center gap-1" id="decline-reason-error">
                          <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                          <span>{reasonValidation.error}</span>
                        </p>
                      ) : showReasonValid ? (
                        <p className="text-[11px] font-semibold text-emerald-600 flex items-center gap-1">
                          <Check className="h-3.5 w-3.5 shrink-0" />
                          <span>ข้อมูลเหตุผลครบถ้วนถูกต้อง</span>
                        </p>
                      ) : (
                        <p className="text-[11px] text-[#64748B]">
                          ระบุเหตุผลที่มีความหมาย (อย่างน้อย {DECLINE_REASON_MIN_LENGTH} ตัวอักษร)
                        </p>
                      )}
                    </div>
                    <span
                      className={`text-[11px] tabular-nums shrink-0 ${
                        showReasonError
                          ? 'text-rose-600 font-bold'
                          : showReasonValid
                          ? 'text-emerald-600 font-bold'
                          : 'text-[#64748B] font-medium'
                      }`}
                      id="decline-reason-counter"
                    >
                      {normalizedReason.length} / ขั้นต่ำ {DECLINE_REASON_MIN_LENGTH} ตัวอักษร
                    </span>
                  </div>
                </div>
              </div>

              {/* Footer */}
              <div className="p-5 bg-[#FAF8F5] border-t border-[#E9E4F5] flex items-center justify-end gap-3 shrink-0">
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => setDeclineModalCourse(null)}
                  className="px-5 py-2.5 rounded-full text-xs sm:text-sm font-bold border border-[#DDD6FE] bg-white hover:bg-[#F5F3FF] text-[#2E1F47] transition cursor-pointer min-h-[42px]"
                  id="btn-cancel-decline-modal"
                >
                  ยกเลิก
                </button>
                <button
                  type="button"
                  disabled={!isDeclineReady || submitting}
                  onClick={handleSubmitDecline}
                  className="px-6 py-2.5 rounded-full text-xs sm:text-sm font-bold bg-rose-600 hover:bg-rose-700 text-white transition inline-flex items-center gap-2 min-h-[42px] shadow-sm cursor-pointer disabled:bg-slate-200 disabled:text-slate-400 disabled:shadow-none disabled:cursor-not-allowed"
                  id="btn-confirm-decline-submit"
                >
                  <XCircle className="h-4 w-4" />
                  <span>{submitting ? 'กำลังบันทึก...' : 'ยืนยันแจ้งไม่สามารถเข้าร่วม'}</span>
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Floating Toast Notification */}
      {portalToast && (
        <div
          className={`fixed bottom-6 right-6 z-50 max-w-md rounded-2xl shadow-xl border p-4 flex items-start gap-3 text-white transition-all duration-200 ${
            portalToast.type === 'success'
              ? 'bg-[#7C3AED] border-[#DDD6FE]'
              : portalToast.type === 'warning'
              ? 'bg-amber-700 border-amber-400'
              : 'bg-rose-700 border-rose-400'
          }`}
          role="status"
          id="portal-toast-notification"
        >
          <div
            className={`w-7 h-7 rounded-full flex items-center justify-center shrink-0 mt-0.5 ${
              portalToast.type === 'success'
                ? 'bg-[#EA580C] text-white'
                : portalToast.type === 'warning'
                ? 'bg-amber-500 text-white'
                : 'bg-rose-500 text-white'
            }`}
          >
            {portalToast.type === 'success' ? (
              <CheckCircle2 className="h-4 w-4" />
            ) : (
              <AlertTriangle className="h-4 w-4" />
            )}
          </div>
          <p className="text-xs sm:text-sm font-medium leading-relaxed flex-1">
            {portalToast.message}
          </p>
          <button
            type="button"
            onClick={() => setPortalToast(null)}
            className="text-white/80 hover:text-white p-1 rounded-full cursor-pointer shrink-0"
            aria-label="ปิดการแจ้งเตือน"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}
    </div>
  );
}
