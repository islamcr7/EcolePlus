import { Navigate, Route, Routes } from 'react-router-dom';
import { useAuth } from './lib/auth.jsx';
import { SettingsProvider, useSettings } from './lib/settings.jsx';
import Layout from './components/Layout.jsx';
import { Loading } from './components/ui.jsx';
import Login from './pages/Login.jsx';
import Dashboard from './pages/Dashboard.jsx';
import Students from './pages/Students.jsx';
import StudentProfile from './pages/StudentProfile.jsx';
import Teachers from './pages/Teachers.jsx';
import TeacherProfile from './pages/TeacherProfile.jsx';
import Groups from './pages/Groups.jsx';
import GroupDetail from './pages/GroupDetail.jsx';
import Timetable from './pages/Timetable.jsx';
import Payments from './pages/Payments.jsx';
import MyPayments from './pages/MyPayments.jsx';
import Materials from './pages/Materials.jsx';
import Remarks from './pages/Remarks.jsx';
import Messages from './pages/Messages.jsx';
import Announcements from './pages/Announcements.jsx';
import Settings from './pages/Settings.jsx';
import Creche from './pages/Creche.jsx';
import MyGrades from './pages/MyGrades.jsx';
import MyAttendance from './pages/MyAttendance.jsx';

export default function App() {
  const { user, ready } = useAuth();
  if (!ready) return <Loading />;
  if (!user) return <Login />;
  // Les paramètres (fonctionnalités activées) sont rechargés à chaque connexion.
  return (
    <SettingsProvider key={user.id}>
      <AppRoutes role={user.role} />
    </SettingsProvider>
  );
}

function AppRoutes({ role }) {
  const { settings, ready } = useSettings();
  if (!ready) return <Loading />;
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<Dashboard />} />
        <Route path="timetable" element={<Timetable />} />
        <Route path="materials" element={<Materials />} />
        <Route path="remarks" element={<Remarks />} />
        <Route path="messages" element={<Messages />} />
        <Route path="messages/:userId" element={<Messages />} />
        <Route path="announcements" element={<Announcements />} />
        {role !== 'student' && <Route path="groups" element={<Groups />} />}
        {role !== 'student' && <Route path="groups/:id" element={<GroupDetail />} />}
        {role !== 'student' && settings.creche_enabled && <Route path="creche" element={<Creche />} />}
        {role === 'admin' && (
          <>
            <Route path="students" element={<Students />} />
            <Route path="students/:id" element={<StudentProfile />} />
            <Route path="teachers" element={<Teachers />} />
            <Route path="teachers/:id" element={<TeacherProfile />} />
            <Route path="payments" element={<Payments />} />
            <Route path="settings" element={<Settings />} />
          </>
        )}
        {role === 'student' && (
          <>
            {settings.grades_enabled && <Route path="grades" element={<MyGrades />} />}
            <Route path="attendance" element={<MyAttendance />} />
            <Route path="payments" element={<MyPayments />} />
          </>
        )}
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  );
}
