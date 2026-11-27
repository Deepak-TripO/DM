import { useState, useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';
import type { TaskItem } from '@/services/taskService';
import { MidFinanceView } from '@/pages/midfinance/MidFinanceView';
import { MidDataSidebar, type MidDataSection } from './MidDataSidebar';
import { MidDataMobileBottomNav } from './MidDataMobileBottomNav';
import { StudentProjectSection } from './StudentProjectSection';

interface MidDataViewProps {
  task: TaskItem;
}

const MID_DATA_SECTIONS: MidDataSection[] = [
  'finance',
  'project',
  'student-project',
  'files',
  'trash',
];

/**
 * MID DATA task workspace with Student Project Tracker and Recent removed from navigation.
 */
export function MidDataView({ task }: MidDataViewProps) {
  const [studentProjectResetKey, setStudentProjectResetKey] = useState(0);
  const [searchParams, setSearchParams] = useSearchParams();

  useEffect(() => {
    if (searchParams.get('section') !== 'student-project' && searchParams.has('studentProjectId')) {
      setSearchParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          next.delete('studentProjectId');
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
            if (section === 'student-project') {
              setStudentProjectResetKey((k) => k + 1);
            }
            onSectionChange(section);
          }}
        />
      )}
      renderMobileNav={({ activeSection, onSectionChange }) => (
        <MidDataMobileBottomNav
          activeSection={(activeSection as MidDataSection) || 'finance'}
          onSectionChange={(section) => {
            if (section === 'student-project') {
              setStudentProjectResetKey((k) => k + 1);
            }
            onSectionChange(section);
          }}
        />
      )}
      renderExtraSection={(section) =>
        section === 'student-project' ? (
          <StudentProjectSection taskId={task.id} resetSignal={studentProjectResetKey} />
        ) : null
      }
    />
  );
}
