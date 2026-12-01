import { useState, useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';
import type { TaskItem } from '@/services/taskService';
import { MidFinanceView } from '@/pages/midfinance/MidFinanceView';
import { MidDataSidebar, type MidDataSection } from './MidDataSidebar';
import { MidDataMobileBottomNav } from './MidDataMobileBottomNav';
import { StudentProjectSection } from './StudentProjectSection';
import { MidDataAdminSection } from './MidDataAdminSection';
import { MidDataProjectsSection } from './MidDataProjectsSection';

interface MidDataViewProps {
  task: TaskItem;
}

const MID_DATA_SECTIONS: MidDataSection[] = [
  'finance',
  'project',
  'student-project',
  'files',
  'trash',
  'admin',
];

/**
 * MID DATA task workspace with Student Project Tracker and Admin Invoice management.
 */
export function MidDataView({ task }: MidDataViewProps) {
  const [projectResetKey, setProjectResetKey] = useState(0);
  const [studentProjectResetKey, setStudentProjectResetKey] = useState(0);
  const [adminResetKey, setAdminResetKey] = useState(0);
  const [searchParams, setSearchParams] = useSearchParams();

  useEffect(() => {
    const section = searchParams.get('section');
    const hasSpId = section !== 'student-project' && searchParams.has('studentProjectId');
    const hasProjectId = section !== 'project' && searchParams.has('projectId');
    const hasAdminParams =
      section !== 'admin' && (searchParams.has('adminView') || searchParams.has('invoiceTab'));

    if (hasSpId || hasProjectId || hasAdminParams) {
      setSearchParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          if (hasSpId) next.delete('studentProjectId');
          if (hasProjectId) next.delete('projectId');
          if (hasAdminParams) {
            next.delete('adminView');
            next.delete('invoiceTab');
          }
          return next;
        },
        { replace: true }
      );
    }
  }, [searchParams, setSearchParams]);

  return (
    <MidFinanceView
      task={task}
      allowedSections={MID_DATA_SECTIONS}
      renderSidebar={({ isOpen, onClose, activeSection, onSectionChange }) => (
        <MidDataSidebar
          isOpen={isOpen}
          onClose={onClose}
          activeSection={(activeSection as MidDataSection) || 'finance'}
          onSectionChange={(section) => {
            if (section === 'project') {
              setProjectResetKey((k) => k + 1);
            }
            if (section === 'student-project') {
              setStudentProjectResetKey((k) => k + 1);
            }
            if (section === 'admin') {
              setAdminResetKey((k) => k + 1);
            }
            onSectionChange(section);
          }}
        />
      )}
      renderMobileNav={({ activeSection, onSectionChange }) => (
        <MidDataMobileBottomNav
          activeSection={(activeSection as MidDataSection) || 'finance'}
          onSectionChange={(section) => {
            if (section === 'project') {
              setProjectResetKey((k) => k + 1);
            }
            if (section === 'student-project') {
              setStudentProjectResetKey((k) => k + 1);
            }
            if (section === 'admin') {
              setAdminResetKey((k) => k + 1);
            }
            onSectionChange(section);
          }}
        />
      )}
      renderExtraSection={(section) => {
        if (section === 'project') {
          return <MidDataProjectsSection taskId={task.id} resetSignal={projectResetKey} />;
        }
        if (section === 'student-project') {
          return <StudentProjectSection taskId={task.id} resetSignal={studentProjectResetKey} />;
        }
        if (section === 'admin') {
          return <MidDataAdminSection taskId={task.id} resetSignal={adminResetKey} />;
        }
        return null;
      }}
    />
  );
}
