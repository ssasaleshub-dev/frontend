import React from 'react';
import { ArrowLeft, ShieldCheck, Mail, Globe } from 'lucide-react';
import { useNavigate } from 'react-router-dom';

export default function PrivacyPolicy() {
  const navigate = useNavigate();

  return (
    <div className="min-h-screen bg-slate-50 py-10 px-4 sm:px-6 lg:px-8">
      <div className="max-w-4xl mx-auto bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden">
        {/* Header */}
        <div className="bg-slate-900 text-white px-6 py-8 sm:px-10">
          <button
            onClick={() => navigate(-1)}
            className="inline-flex items-center gap-2 text-sm text-slate-300 hover:text-white mb-6 transition"
          >
            <ArrowLeft className="w-4 h-4" />
            Back
          </button>
          <div className="flex items-center gap-3">
            <ShieldCheck className="w-8 h-8 text-blue-400" />
            <h1 className="text-2xl sm:text-3xl font-bold">Privacy Policy for SSA CRM</h1>
          </div>
          <p className="text-slate-400 text-sm mt-2">
            Effective Date: November 2, 2026 | Last Updated: December 28, 2026
          </p>
        </div>

        {/* Content */}
        <div className="p-6 sm:p-10 space-y-8 text-slate-700 leading-relaxed text-sm sm:text-base">
          <section>
            <p>
              This Privacy Policy applies to the <strong>SSA CRM</strong> mobile application and platform operated by{' '}
              <strong>SSA Sales Hub</strong> (&quot;we&quot;, &quot;our&quot;, or &quot;us&quot;). We are committed to protecting your
              personal data and ensuring transparency regarding how information is collected, used, and safeguarded.
            </p>
          </section>

          <section>
            <h2 className="text-lg sm:text-xl font-semibold text-slate-900 mb-3">1. Information We Collect</h2>
            <ul className="list-disc pl-5 space-y-2 text-slate-600">
              <li>
                <strong>User Account Information:</strong> Name, professional email address, phone number, role, and authentication credentials when accessing authorized staff portals.
              </li>
              <li>
                <strong>Candidate & Lead Data:</strong> Information regarding client inquiries, visa applications, contact information, education, and consultation notes entered into the CRM by authorized staff.
              </li>
              <li>
                <strong>Device & Usage Data:</strong> Device model, operating system version, the installed app version, the date and time you last used SSA CRM, and unique Firebase Cloud Messaging (FCM) device registration tokens used strictly for sending operational push alerts. Your administrators can see your app version and when you last used SSA CRM.
              </li>
              <li>
                <strong>App Permissions:</strong>
                <ul className="list-circle pl-5 mt-1 space-y-1">
                  <li><strong>Notifications (POST_NOTIFICATIONS):</strong> Used to deliver timely calendar reminders, lead updates, and team alerts.</li>
                  <li><strong>Network Access (INTERNET / ACCESS_NETWORK_STATE):</strong> Required to synchronize CRM records securely with the central database.</li>
                  {/* CALL POPUP OFF
                  <li><strong>Phone and Call Log (READ_PHONE_STATE / READ_CALL_LOG, Android, optional):</strong> Used to notice calls between signed-in staff and leads, including calls made while the app is closed, and to ask for the call status. The call log is read when a call ends and when the app is opened. The phone number of each new call is checked with our server; only calls with a lead are saved (number, direction, time, duration, call status and notes). Other calls are not stored.</li>
                  <li><strong>Display Over Other Apps (SYSTEM_ALERT_WINDOW, Android, optional):</strong> Used only to open the call status form right after a call with a lead. Without it the app shows a notification instead.</li>
                  */}
                  <li><strong>Audio Files (READ_MEDIA_AUDIO / READ_EXTERNAL_STORAGE, Android, optional):</strong> Used to find the phone&apos;s own recording of a call with a lead and attach it to that lead. The app does not record calls itself.</li>
                </ul>
              </li>
            </ul>
          </section>

          <section>
            <h2 className="text-lg sm:text-xl font-semibold text-slate-900 mb-3">2. How We Use Your Information</h2>
            <ul className="list-disc pl-5 space-y-2 text-slate-600">
              <li>Authenticating users and providing role-based CRM access.</li>
              <li>Managing candidate inquiries, visa workflows, and calendar event schedules.</li>
              <li>Delivering real-time push notifications regarding scheduled callbacks, new assignments, and reminder alerts.</li>
              <li>Monitoring platform health and debugging unexpected errors.</li>
            </ul>
          </section>

          <section>
            <h2 className="text-lg sm:text-xl font-semibold text-slate-900 mb-3">3. Push Notifications & Firebase Cloud Messaging (FCM)</h2>
            <p className="text-slate-600">
              SSA CRM uses <strong>Google Firebase Cloud Messaging (FCM)</strong> to provide push notifications. When you grant notification permission, an anonymous device token is generated by Google Services and transmitted to our server to route notifications directly to your device. You can disable push notifications at any time via your device system settings.
            </p>
          </section>

          <section>
            <h2 className="text-lg sm:text-xl font-semibold text-slate-900 mb-3">4. Google User Data Disclosure &amp; Third-Party Services</h2>
            <div className="p-4 bg-slate-50 border border-slate-200 rounded-lg text-slate-700 space-y-2 mb-3">
              <p>
                <strong>Google User Data Policy Compliance:</strong> SSA Saleshub accesses your Google Calendar to create meeting events with Google Meet links, and Google Sheets to import lead data upon your request. SSA Saleshub does not sell your Google personal data to third parties, nor do we use it for advertising or training AI models. All access tokens are securely encrypted in our database.
              </p>
              <p className="text-xs text-slate-600">
                <strong>User Rights &amp; Revocation:</strong> Users can revoke Google integration access at any time from the Integrations page or via Google Account Security settings (<a href="https://myaccount.google.com/permissions" target="_blank" rel="noreferrer" className="text-blue-600 underline">Google Permissions Manager</a>).
              </p>
            </div>
            <p className="text-slate-600 mb-2">
              We do not sell, rent, or trade your personal information. Data may be processed by trusted infrastructure service providers strictly for delivering app services:
            </p>
            <ul className="list-disc pl-5 space-y-1 text-slate-600">
              <li><strong>Google Firebase / Google Cloud:</strong> For reliable notification delivery and push token routing.</li>
              <li><strong>Cloudflare:</strong> For secure hosting and content delivery.</li>
            </ul>
          </section>

          <section>
            <h2 className="text-lg sm:text-xl font-semibold text-slate-900 mb-3">5. Data Security</h2>
            <p className="text-slate-600">
              We employ industry-standard administrative, physical, and technical safeguards (including HTTPS/TLS encryption in transit and secure database storage) to prevent unauthorized access, alteration, or disclosure of your information.
            </p>
          </section>

          <section>
            <h2 className="text-lg sm:text-xl font-semibold text-slate-900 mb-3">6. Data Retention and Deletion</h2>
            <p className="text-slate-600">
              We retain personal and CRM data for as long as necessary to fulfill the operational purposes outlined in this policy or to comply with statutory legal requirements. Users and authorized administrators may request review, modification, or deletion of their account and associated data by contacting our support team.
            </p>
          </section>

          <section>
            <h2 className="text-lg sm:text-xl font-semibold text-slate-900 mb-3">7. Children&apos;s Privacy</h2>
            <p className="text-slate-600">
              Our application is an enterprise business software tool intended for professionals and is not directed at children under the age of 13. We do not knowingly collect personal information from children.
            </p>
          </section>

          <div className="bg-slate-50 border border-slate-200 rounded-xl p-5 space-y-3">
            <h3 className="font-semibold text-slate-900">Contact Us</h3>
            <p className="text-sm text-slate-600">
              If you have questions or concerns regarding this Privacy Policy or wish to exercise data rights, please contact us at:
            </p>
            <div className="flex flex-col sm:flex-row gap-4 pt-1 text-sm text-slate-700">
              <div className="flex items-center gap-2">
                <Mail className="w-4 h-4 text-blue-600" />
                <span>support@ssasaleshub.cloud</span>
              </div>
              <div className="flex items-center gap-2">
                <Globe className="w-4 h-4 text-blue-600" />
                <span>https://www.ssasaleshub.cloud</span>
              </div>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="bg-slate-100 border-t border-slate-200 px-6 py-4 text-center text-xs text-slate-500">
          &copy; 2026 SSA Sales Hub. All rights reserved.
        </div>
      </div>
    </div>
  );
}

