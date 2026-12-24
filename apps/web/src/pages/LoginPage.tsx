import { useState, type ReactNode } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { Navigate, useNavigate } from 'react-router-dom'
import {
  ArrowLeftRight,
  BarChart3,
  Bell,
  Check,
  ChefHat,
  ClipboardCheck,
  Eye,
  EyeOff,
  History,
  Lock,
  MapPin,
  MessageCircleQuestion,
  Package,
  ShieldCheck,
  ShoppingCart,
  type LucideIcon,
} from 'lucide-react'
import { Button } from '@/components/Button'
import { Input } from '@/components/Input'
import { BrandLogo } from '@/components/BrandLogo'
import { useAuth } from '@/features/auth/AuthContext'
import { getErrorMessage } from '@/api/errors'
import { ServerWakingNotice } from '@/components/ServerWakingNotice'
import { getDefaultRouteForUser } from '@/constants/nav'
import { cn } from '@/utils/cn'

const loginSchema = z.object({
  username: z.string().min(1, 'กรุณากรอกชื่อผู้ใช้งาน'),
  password: z.string().min(1, 'กรุณากรอกรหัสผ่าน'),
})

type LoginFormValues = z.infer<typeof loginSchema>

const TRUST_BADGES: Array<{ icon: LucideIcon; label: string }> = [
  { icon: ShieldCheck, label: 'สิทธิ์ตามบทบาท' },
  { icon: MapPin, label: 'จำกัดการเข้าถึงราย โซน' },
  { icon: History, label: 'บันทึกการเคลื่อนไหวแก้ย้อนหลังไม่ได้' },
  { icon: Lock, label: 'เชื่อมต่อแบบเข้ารหัส HTTPS' },
  { icon: ClipboardCheck, label: 'ประวัติการใช้งานเก็บ 180 วัน' },
]

const FEATURES: Array<{ icon: LucideIcon; chip: string; title: string; body: string }> = [
  {
    icon: Package,
    chip: 'bg-blue-100 text-blue-700',
    title: 'สต๊อกแยกโซน แบบเรียลไทม์',
    body: 'คลังกลาง ครัว หน้าร้าน ห้องเย็น เห็นยอดคงเหลือของแต่ละโซนและยอดรวมทั้งร้าน แสดงเป็นลัง/แพ็กให้อ่านง่าย',
  },
  {
    icon: ArrowLeftRight,
    chip: 'bg-indigo-100 text-indigo-700',
    title: 'ใบเบิก → อนุมัติ → โอน',
    body: 'ครัวขอของ ผู้จัดการอนุมัติ คลังจ่ายของ สต๊อกย้ายโซนเมื่อโอนจริงเท่านั้น ย้อนรายการได้ถ้าจ่ายผิด',
  },
  {
    icon: ShoppingCart,
    chip: 'bg-green-100 text-green-700',
    title: 'ใบสั่งซื้อและรับของ',
    body: 'สั่งเป็นลัง รับเข้าเป็นขวดอัตโนมัติ ต้นทุนต่อหน่วยคำนวณให้ ใบวางบิลแยกตาม Supplier',
  },
  {
    icon: ChefHat,
    chip: 'bg-amber-100 text-amber-700',
    title: 'แปรรูป / แบ่ง Portion',
    body: 'ตัดวัตถุดิบดิบเป็นชิ้นพร้อมขาย ระบบตัดของดิบ เพิ่มของพร้อมใช้ และเฉลี่ยต้นทุนให้',
  },
  {
    icon: ClipboardCheck,
    chip: 'bg-red-100 text-red-700',
    title: 'ตรวจนับและของเสีย',
    body: 'นับของจริงเทียบกับระบบ บันทึกของเสียพร้อมเหตุผล ผ่านการอนุมัติก่อนปรับยอดทุกครั้ง',
  },
  {
    icon: BarChart3,
    chip: 'bg-violet-100 text-violet-700',
    title: 'รายงานและ Excel',
    body: 'สต๊อกรายวัน ต้นทุน ของเสีย จัดซื้อ เทียบโซน ส่งออก Excel / PDF และมีผู้ช่วยถามวิธีใช้งาน',
  },
]

const ROLES: Array<{ title: string; subtitle: string; tag?: string; items: string[]; featured?: boolean }> = [
  {
    title: 'พนักงานครัว / หน้าร้าน',
    subtitle: 'ใช้งานหน้างานทุกวัน บนมือถือ',
    items: ['สร้างใบเบิกเข้าโซนของตัวเอง', 'ดูสต๊อกเฉพาะโซนที่ได้รับสิทธิ์', 'แจ้งของเสีย ตรวจนับตามรอบ'],
  },
  {
    title: 'ผู้จัดการสต๊อก',
    subtitle: 'คุมคลัง รับสินค้า จ่ายสินค้า',
    tag: 'ดูแลสต๊อกทั้งร้าน',
    featured: true,
    items: [
      'รับสินค้า / จ่ายสินค้า / โอนระหว่างโซน',
      'จ่ายสินค้าตามใบเบิกที่อนุมัติแล้ว',
      'แปรรูป แบ่ง Portion ตรวจนับ',
      'ประวัติการเคลื่อนไหวทั้งหมด',
    ],
  },
  {
    title: 'เจ้าของร้าน / ผู้จัดการร้าน',
    subtitle: 'เห็นภาพรวมและตัดสินใจ',
    items: [
      'แดชบอร์ดและรายงานทุกประเภท',
      'อนุมัติใบเบิก ใบสั่งซื้อ ของเสีย',
      'จัดการผู้ใช้ บทบาท และโซน',
      'ดูประวัติการใช้งานทั้งหมด',
    ],
  },
]

function SectionHeading({ eyebrow, title, accent, body }: { eyebrow: string; title: string; accent?: string; body?: string }) {
  return (
    <div className="flex flex-col items-center gap-3 text-center">
      <span className="text-sm font-bold tracking-wider text-primary">{eyebrow}</span>
      <h2 className="text-3xl font-extrabold text-text-primary sm:text-4xl">
        {title} {accent ? <span className="text-accent">{accent}</span> : null}
      </h2>
      {body ? <p className="max-w-2xl text-base leading-relaxed text-slate-600 sm:text-lg">{body}</p> : null}
    </div>
  )
}

function LoginForm() {
  const { login } = useAuth()
  const navigate = useNavigate()
  const [formError, setFormError] = useState<string | null>(null)
  const [showPassword, setShowPassword] = useState(false)

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<LoginFormValues>({ resolver: zodResolver(loginSchema) })

  const onSubmit = async (values: LoginFormValues) => {
    setFormError(null)
    try {
      const user = await login(values.username, values.password)
      navigate(user.mustChangePassword ? '/change-password' : getDefaultRouteForUser(user), { replace: true })
    } catch (error) {
      setFormError(getErrorMessage(error, 'เข้าสู่ระบบไม่สำเร็จ'))
    }
  }

  return (
    <form
      id="login"
      onSubmit={(event) => void handleSubmit(onSubmit)(event)}
      className="glass-strong animate-rise relative z-10 flex w-full max-w-md scroll-mt-28 flex-col gap-4 rounded-3xl p-6 sm:p-8"
    >
      <div>
        <h1 className="text-2xl font-bold text-text-primary">เข้าสู่ระบบ</h1>
        <p className="text-sm text-text-secondary">ใช้ชื่อผู้ใช้ที่ได้รับจากเจ้าของร้าน</p>
      </div>
      <Input
        label="ชื่อผู้ใช้งาน"
        autoComplete="username"
        autoFocus
        error={errors.username?.message}
        {...register('username')}
      />
      <div className="relative">
        <Input
          label="รหัสผ่าน"
          type={showPassword ? 'text' : 'password'}
          autoComplete="current-password"
          className="pr-12"
          error={errors.password?.message}
          {...register('password')}
        />
        <button
          type="button"
          onClick={() => setShowPassword((shown) => !shown)}
          aria-label={showPassword ? 'ซ่อนรหัสผ่าน' : 'แสดงรหัสผ่าน'}
          className="absolute right-0.5 top-[1.875rem] flex size-10 items-center justify-center rounded-xl text-text-secondary hover:text-primary"
        >
          {showPassword ? <EyeOff className="size-5" /> : <Eye className="size-5" />}
        </button>
      </div>
      {formError ? (
        <p role="alert" className="rounded-xl bg-danger-light px-3 py-2 text-sm text-red-700">
          {formError}
        </p>
      ) : null}
      <Button type="submit" size="lg" isLoading={isSubmitting} className="mt-1 w-full">
        เข้าสู่ระบบ
      </Button>
      {isSubmitting ? <ServerWakingNotice /> : null}
      <p className="flex items-start gap-2 text-xs leading-relaxed text-text-secondary">
        <Lock className="mt-0.5 size-3.5 shrink-0 text-success" />
        เชื่อมต่อแบบเข้ารหัส · ลืมรหัสผ่าน ติดต่อเจ้าของร้านเพื่อรีเซ็ต
      </p>
    </form>
  )
}

/** Decorative chart behind the login card. Not real data: the page is shown before sign-in. */
function HeroIllustration() {
  return (
    <div aria-hidden="true" className="glass relative -mt-8 ml-auto w-full max-w-md rounded-3xl px-5 pb-5 pt-12">
      <div className="flex items-center justify-between">
        <span className="text-sm font-bold text-text-primary">มูลค่ารับเข้า เทียบ ใช้ออก</span>
        <span className="rounded-full bg-success-light px-2 py-0.5 text-xs font-semibold text-green-700">ภาพประกอบ</span>
      </div>
      <svg viewBox="0 0 400 130" className="mt-2 h-32 w-full" preserveAspectRatio="none">
        <defs>
          <linearGradient id="hero-area" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#2563eb" stopOpacity=".35" />
            <stop offset="1" stopColor="#2563eb" stopOpacity="0" />
          </linearGradient>
        </defs>
        <path d="M0 100 C40 92 60 70 100 72 S160 50 200 46 S270 40 300 30 S370 22 400 18 L400 130 L0 130Z" fill="url(#hero-area)" />
        <path d="M0 100 C40 92 60 70 100 72 S160 50 200 46 S270 40 300 30 S370 22 400 18" fill="none" stroke="#2563eb" strokeWidth="3" />
        <path d="M0 112 C50 108 90 96 140 94 S230 80 280 74 S360 64 400 60" fill="none" stroke="#7c3aed" strokeWidth="2.5" strokeDasharray="6 6" />
      </svg>
      <div className="mt-2 flex h-7 items-end gap-1.5">
        {[40, 55, 35, 70, 60, 90, 100].map((height, index) => (
          <span key={index} className="flex-1 rounded bg-green-300" style={{ height: `${height}%`, opacity: 0.5 + index * 0.07 }} />
        ))}
      </div>
    </div>
  )
}

function FloatingBadge({ className, icon, title, body }: { className: string; icon: ReactNode; title: string; body: string }) {
  return (
    <div aria-hidden="true" className={cn('glass-strong absolute z-20 hidden items-center gap-2.5 rounded-2xl px-3.5 py-2.5 text-xs sm:flex', className)}>
      {icon}
      <span className="flex flex-col">
        <span className="font-bold text-text-primary">{title}</span>
        <span className="text-text-secondary">{body}</span>
      </span>
    </div>
  )
}

function DashboardPreview() {
  const kpis = [
    { label: 'มูลค่าสต๊อก', value: '฿184,520', delta: '+2.4%', deltaClass: 'text-green-700' },
    { label: 'ของใกล้หมด', value: '12 รายการ', valueClass: 'text-amber-700' },
    { label: 'รออนุมัติ', value: '5 รายการ', valueClass: 'text-primary' },
    { label: 'ของเสียเดือนนี้', value: '฿6,240', delta: '−8.1%', deltaClass: 'text-green-700' },
  ]
  const levels = [
    { name: 'น้ำปลา', percent: 35, color: 'bg-orange-500' },
    { name: 'ปลาทูนึ่ง', percent: 62, color: 'bg-yellow-500' },
    { name: 'ข้าวหอมมะลิ', percent: 90, color: 'bg-primary' },
  ]
  return (
    <div className="glass flex flex-col gap-5 rounded-[1.75rem] p-4 sm:p-6">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {kpis.map((kpi) => (
          <div key={kpi.label} className="flex flex-col gap-1 rounded-2xl bg-white/75 p-4">
            <span className="text-sm text-slate-600">{kpi.label}</span>
            <span className={cn('num text-xl font-extrabold sm:text-2xl', kpi.valueClass)}>
              {kpi.value} {kpi.delta ? <span className={cn('text-xs', kpi.deltaClass)}>{kpi.delta}</span> : null}
            </span>
          </div>
        ))}
      </div>
      <div className="flex flex-col gap-5 lg:flex-row">
        <div className="flex min-w-0 flex-[2] flex-col gap-3 rounded-2xl bg-white/75 p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-bold">มูลค่าความเคลื่อนไหว 14 วัน</span>
            <span className="flex gap-4 text-xs text-slate-600">
              <span className="flex items-center gap-1.5"><span className="size-2.5 rounded-full bg-primary" />รับเข้า</span>
              <span className="flex items-center gap-1.5"><span className="size-2.5 rounded-full bg-violet" />ใช้ออก</span>
              <span className="flex items-center gap-1.5"><span className="size-2.5 rounded-full bg-orange-500" />ของเสีย</span>
            </span>
          </div>
          <svg viewBox="0 0 640 200" className="h-48 w-full" preserveAspectRatio="none" aria-hidden="true">
            <defs>
              <linearGradient id="preview-area" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0" stopColor="#2563eb" stopOpacity=".28" />
                <stop offset="1" stopColor="#2563eb" stopOpacity="0" />
              </linearGradient>
            </defs>
            <path d="M0 40H640M0 90H640M0 140H640M0 190H640" stroke="#e2e8f0" />
            <path d="M0 150 C60 140 90 100 150 110 S240 70 300 80 S400 40 460 55 S580 30 640 28 L640 190 L0 190Z" fill="url(#preview-area)" />
            <path d="M0 150 C60 140 90 100 150 110 S240 70 300 80 S400 40 460 55 S580 30 640 28" fill="none" stroke="#2563eb" strokeWidth="3" />
            <path d="M0 165 C70 160 120 140 180 138 S300 120 360 112 S520 96 640 90" fill="none" stroke="#7c3aed" strokeWidth="2.5" strokeDasharray="7 6" />
            <path d="M0 182 C80 180 160 176 240 178 S400 170 480 172 S600 168 640 170" fill="none" stroke="#f97316" strokeWidth="2" />
          </svg>
        </div>
        <div className="flex min-w-0 flex-1 flex-col gap-3 rounded-2xl bg-white/75 p-5">
          <span className="font-bold">ระดับสต๊อกเทียบขั้นต่ำ</span>
          {levels.map((level) => (
            <div key={level.name} className="flex flex-col gap-1.5 text-sm">
              <span className="flex justify-between">
                <span>{level.name}</span>
                <span className="num">{level.percent}%</span>
              </span>
              <span className="h-2 rounded-full bg-slate-200">
                <span className={cn('block h-2 rounded-full', level.color)} style={{ width: `${level.percent}%` }} />
              </span>
            </div>
          ))}
          <span className="mt-auto pt-2 text-xs text-text-secondary">ตัวเลขในส่วนนี้เป็นข้อมูลตัวอย่าง</span>
        </div>
      </div>
    </div>
  )
}

/** Public landing page with the sign-in form in its hero -- the only page shown before login. */
export function LoginPage() {
  const { user, isLoading } = useAuth()
  // Already signed in (e.g. opened /login from a bookmark): go straight to the app.
  if (!isLoading && user) {
    return <Navigate to={user.mustChangePassword ? '/change-password' : getDefaultRouteForUser(user)} replace />
  }
  return (
    <div className="min-h-screen overflow-x-hidden text-text-primary">
      <div className="sticky top-0 z-30 mx-auto max-w-6xl px-3 pt-3 sm:px-6 sm:pt-5">
        <nav aria-label="เมนูหน้าแรก" className="glass flex items-center justify-between gap-3 rounded-2xl py-2.5 pl-4 pr-2.5">
          <BrandLogo variant="full" />
          <div className="hidden gap-7 text-sm text-slate-700 md:flex">
            <a href="#features" className="hover:text-primary">ฟีเจอร์</a>
            <a href="#preview" className="hover:text-primary">ตัวอย่างแดชบอร์ด</a>
            <a href="#roles" className="hover:text-primary">บทบาทผู้ใช้</a>
            <a href="#trust" className="hover:text-primary">ความปลอดภัย</a>
          </div>
          <a
            href="#login"
            className="flex h-11 shrink-0 items-center whitespace-nowrap rounded-xl bg-gradient-to-br from-primary to-accent px-4 text-sm font-semibold text-white shadow-md shadow-primary/30 hover:brightness-110 sm:px-5"
          >
            เข้าสู่ระบบ
          </a>
        </nav>
      </div>

      <section className="mx-auto flex max-w-6xl flex-col gap-12 px-4 pb-12 pt-10 sm:px-6 lg:flex-row lg:items-center lg:gap-14 lg:pt-16">
        <div className="flex min-w-0 flex-1 flex-col gap-6">
          <span className="flex w-fit items-center gap-2.5 rounded-full bg-primary/10 px-3.5 py-2 text-sm font-semibold text-primary">
            <span className="animate-live size-2 rounded-full bg-success" />
            สต๊อกทุกโซนอัปเดตทันทีที่มีการเคลื่อนไหว
          </span>
          <h2 className="text-4xl font-extrabold leading-[1.2] tracking-tight sm:text-5xl lg:text-[3.4rem]">
            รู้ทุกความเคลื่อนไหว
            <br />
            <span className="text-gradient">
              ของวัตถุดิบ <span className="whitespace-nowrap">ในทุกโซน</span>
            </span>
          </h2>
          <p className="max-w-xl text-lg leading-relaxed text-slate-600">
            รับของ เบิกของ โอนระหว่างโซน ตรวจนับ และของเสีย อยู่ในที่เดียว ทุกรายการมีบันทึกย้อนหลัง
            เจ้าของร้านเห็นภาพรวม พนักงานเห็นเฉพาะงานของตัวเอง
          </p>
          <div className="flex flex-wrap gap-3">
            <a href="#preview" className="glass flex h-12 items-center rounded-2xl px-6 font-semibold text-blue-900 hover:bg-white">
              ดูตัวอย่างแดชบอร์ด
            </a>
          </div>
          <dl className="flex flex-wrap gap-x-10 gap-y-4 pt-2">
            {[
              ['205', 'รายการวัตถุดิบในระบบ'],
              ['6', 'บทบาทผู้ใช้ แยกสิทธิ์ชัดเจน'],
              ['100%', 'ทุกการเคลื่อนไหวตรวจย้อนได้'],
            ].map(([value, label]) => (
              <div key={label} className="flex flex-col-reverse">
                <dt className="text-sm text-slate-600">{label}</dt>
                <dd className="num text-3xl font-extrabold">{value}</dd>
              </div>
            ))}
          </dl>
        </div>

        <div className="relative order-first flex min-w-0 flex-1 flex-col items-center lg:order-none lg:items-stretch">
          <LoginForm />
          <HeroIllustration />
          <FloatingBadge
            className="-right-2 top-4"
            icon={<span className="animate-live size-2.5 rounded-full bg-success" />}
            title="ซิงก์ข้อมูลแล้ว"
            body="ทุก 60 วินาที"
          />
          <FloatingBadge
            className="-right-3 bottom-28"
            icon={
              <span className="flex size-8 items-center justify-center rounded-xl bg-warning-light text-amber-700">
                <Bell className="size-4" />
              </span>
            }
            title="ใบเบิกใหม่จากครัว"
            body="รออนุมัติ"
          />
        </div>
      </section>

      <section id="trust" className="mx-auto max-w-6xl scroll-mt-28 px-4 pb-10 sm:px-6">
        <ul className="glass flex flex-wrap justify-between gap-x-7 gap-y-4 rounded-2xl px-6 py-4 text-sm font-semibold text-slate-800">
          {TRUST_BADGES.map((badge) => (
            <li key={badge.label} className="flex items-center gap-2.5">
              <badge.icon className="size-5 text-primary" />
              {badge.label}
            </li>
          ))}
        </ul>
      </section>

      <section id="features" className="mx-auto flex max-w-6xl scroll-mt-28 flex-col gap-10 px-4 py-16 sm:px-6">
        <SectionHeading
          eyebrow="ฟีเจอร์"
          title="ครบทุกงานสต๊อก"
          accent="ตั้งแต่รับของจนถึงรายงาน"
          body="ทุกปุ่มที่กด กลายเป็นตัวเลขที่ถูกต้องในรายงาน ไม่ต้องจดซ้ำในกระดาษหรือ Excel"
        />
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {FEATURES.map((feature) => (
            <div key={feature.title} className="glass flex flex-col gap-3 rounded-3xl p-6 transition-transform duration-200 hover:-translate-y-1">
              <span className={cn('flex size-12 items-center justify-center rounded-2xl', feature.chip)}>
                <feature.icon className="size-6" />
              </span>
              <h3 className="text-lg font-bold">{feature.title}</h3>
              <p className="text-[0.95rem] leading-relaxed text-slate-600">{feature.body}</p>
            </div>
          ))}
        </div>
      </section>

      <section id="preview" className="mx-auto flex max-w-6xl scroll-mt-28 flex-col gap-8 px-4 py-10 sm:px-6">
        <SectionHeading eyebrow="ตัวอย่างแดชบอร์ด" title="เปิดมาก็เห็นว่า" accent="วันนี้ต้องทำอะไร" />
        <DashboardPreview />
      </section>

      <section id="roles" className="mx-auto flex max-w-6xl scroll-mt-28 flex-col gap-9 px-4 py-16 sm:px-6">
        <SectionHeading eyebrow="บทบาทผู้ใช้" title="แต่ละคน เห็นเฉพาะที่ต้องใช้" body="เจ้าของร้านปรับสิทธิ์ได้เองที่เมนู “บทบาท” ไม่ต้องแก้ระบบ" />
        <div className="grid items-stretch gap-6 md:grid-cols-3">
          {ROLES.map((role) => (
            <div
              key={role.title}
              className={cn(
                'flex flex-col gap-5 rounded-3xl p-7 transition-transform duration-200 hover:-translate-y-1',
                role.featured
                  ? 'bg-gradient-to-br from-blue-700 to-indigo-700 text-white shadow-2xl shadow-indigo-500/40'
                  : 'glass',
              )}
            >
              <div className="flex flex-col gap-1.5">
                {role.tag ? (
                  <span className="w-fit rounded-full bg-white/20 px-2.5 py-1 text-xs font-bold">{role.tag}</span>
                ) : null}
                <span className="text-xl font-extrabold">{role.title}</span>
                <span className={cn('text-sm', role.featured ? 'text-blue-100' : 'text-slate-600')}>{role.subtitle}</span>
              </div>
              <ul className="flex flex-col gap-3 text-[0.95rem]">
                {role.items.map((item) => (
                  <li key={item} className="flex gap-2.5">
                    <Check className={cn('mt-0.5 size-4 shrink-0', role.featured ? 'text-green-300' : 'text-success')} strokeWidth={3} />
                    {item}
                  </li>
                ))}
              </ul>
              <a
                href="#login"
                className={cn(
                  'mt-auto flex h-12 items-center justify-center rounded-2xl font-semibold',
                  role.featured ? 'bg-white text-primary hover:bg-blue-50' : 'bg-primary/10 text-primary hover:bg-primary/15',
                )}
              >
                เข้าสู่ระบบ
              </a>
            </div>
          ))}
        </div>
      </section>

      <footer className="mx-auto max-w-6xl px-4 pb-10 sm:px-6">
        <div className="glass flex flex-wrap items-center justify-between gap-4 rounded-2xl px-6 py-5 text-sm text-slate-600">
          <span className="flex items-center gap-3">
            <MessageCircleQuestion className="size-5 shrink-0 text-primary" />
            <span>
              <span className="font-bold text-text-primary">ใช้งานไม่เป็น?</span> หลังเข้าสู่ระบบ กดปุ่ม “ถามวิธีใช้งาน” มุมขวาล่าง
            </span>
          </span>
          <span>© Meena Platoo · มีนาปลาทู</span>
        </div>
      </footer>
    </div>
  )
}
