import { lazy, Suspense, useEffect, useRef, useState, type Ref } from 'react'
import { motion, AnimatePresence, useScroll, useTransform } from 'framer-motion'
import { WORKS, SECTION_COVERS, type WorkListItem, type WorkSection, type WorksLang } from '../data/works'
import { getWorkDoc } from '../data/workDocs'
import { quoteFor } from '../data/recognition'
import ScrollTopButton from './ScrollTopButton'
import { useStore } from '../store'
import { track } from '../analytics'
import { ProjectArt, PROJECT_LOOK } from './ProjectArt'

const MarkdownBody = lazy(() => import('./MarkdownBody'))

const EASE = [0.22, 1, 0.36, 1]

// 极简清单的一行：作品名靠左、数据(播放量/标签)靠右、发丝线分隔；整行可点开全屏详情
function WorkLine({ item, onOpen }: { item: WorkListItem; onOpen: (item: WorkListItem) => void }) {
  const hasMeta = item.meta || (item.tags && item.tags.length)
  return (
    <li className="wk-line">
      <button className="wk-line-btn" onClick={() => onOpen(item)}>
        <span className="wk-line-name">{item.name}</span>
        {hasMeta && (
          <span className="wk-line-meta">
            {item.meta && <span className="wk-line-num">{item.meta}</span>}
            {item.tags &&
              item.tags.map((t, i) => (
                <span key={i} className="wk-line-tag">
                  {t}
                </span>
              ))}
          </span>
        )}
      </button>
    </li>
  )
}

// 一张全高板块卡：左侧整高配图，右侧文字（编号 + 标题 + 清单）
function SectionCard({
  section,
  data,
  onOpen,
}: {
  section: WorkSection
  data: WorksLang
  onOpen: (item: WorkListItem) => void
}) {
  const [coverError, setCoverError] = useState(false)
  const cover = SECTION_COVERS[section.id]
  return (
    <div className="wk-card">
      <div className="wk-card-head">
        <span className="wk-card-no">{section.no}</span>
        <h3 className="wk-card-title">{section.title}</h3>
        <span className="wk-card-tagline">{section.tagline}</span>
      </div>
      <div className="wk-card-cover">
        {cover && !coverError ? (
          <img src={cover} alt="" onError={() => setCoverError(true)} />
        ) : (
          <div className="wk-card-cover-ph" aria-hidden="true">
            <span className="wk-card-cover-no">{section.no}</span>
          </div>
        )}
      </div>
      <SectionWorks section={section} data={data} onOpen={onOpen} />
    </div>
  )
}

// 板块内的作品清单（items 扁平 / groups 分组 / awards · footer 底部小字）
function SectionWorks({
  section,
  data,
  onOpen,
}: {
  section: WorkSection
  data: WorksLang
  onOpen: (item: WorkListItem) => void
}) {
  return (
    <div className="wk-card-body">
      {section.items && (
        <ul className="wk-list">
          {section.items.map((it, i) => (
            <WorkLine key={i} item={it} onOpen={onOpen} />
          ))}
        </ul>
      )}

      {section.groups &&
        section.groups.map((g, gi) => (
          <div key={gi} className="wk-sub">
            <div className="wk-sub-head">{g.heading}</div>
            <ul className="wk-list">
              {g.items.map((it, i) => (
                <WorkLine key={i} item={{ name: it }} onOpen={onOpen} />
              ))}
            </ul>
          </div>
        ))}

      {(section.awards || section.footer) && (
        <div className="wk-foot">
          {section.awards && (
            <p className="wk-foot-line">
              <span className="wk-foot-label">{data.awardsLabel}</span>
              <span className="wk-foot-val accent">{section.awards.join('  ·  ')}</span>
            </p>
          )}
          {section.footer && <p className="wk-foot-line">{section.footer}</p>}
        </div>
      )}
    </div>
  )
}

// 全屏沉浸详情：渲染该作品的 md（banner + 标题 + markdown 正文 + 外链）；
// Render **bold** inside a plain one-line string (used by the Why / How / Outcome summary)
function withBold(text: string) {
  return text.split(/(\*\*[^*]+\*\*)/g).map((part, i) =>
    part.startsWith('**') && part.endsWith('**') ? <strong key={i}>{part.slice(2, -2)}</strong> : part,
  )
}

// 无 md 时回退到占位 banner + meta/标签简介
function WorkDetail({
  item,
  data,
  onClose,
}: {
  item: WorkListItem
  data: WorksLang
  onClose: () => void
}) {
  const [bannerError, setBannerError] = useState(false)
  const doc = getWorkDoc(item.slug)
  const mdRef = useRef<HTMLDivElement>(null)
  const scrollRef = useRef<HTMLDivElement>(null)
  const [copied, setCopied] = useState(false)
  const copyLink = () => {
    const url = `${window.location.origin}${window.location.pathname}#${encodeURIComponent(item.slug || item.name)}`
    const done = () => {
      setCopied(true)
      track('case_link_copy', item.slug || item.name)
      window.setTimeout(() => setCopied(false), 1800)
    }
    if (navigator.clipboard) navigator.clipboard.writeText(url).then(done, () => {})
    else done()
  }

  // Videos in a case study play while on screen and pause when scrolled away.
  useEffect(() => {
    const root = mdRef.current
    if (!root) return
    const vids = Array.from(root.querySelectorAll('video'))
    if (!vids.length) return
    vids.forEach((v) => {
      v.loop = true
      v.muted = true
    })
    // Always start muted: visitors may be at work. The video's own controls turn sound on.
    const play = (v: HTMLVideoElement) => {
      v.muted = true
      v.play().catch(() => {})
    }
    const io = new IntersectionObserver(
      (entries) =>
        entries.forEach((e) => {
          const v = e.target as HTMLVideoElement
          if (e.isIntersecting) play(v)
          else v.pause()
        }),
      { threshold: 0.6 },
    )
    vids.forEach((v) => io.observe(v))
    return () => io.disconnect()
  }, [doc])
  const title = (doc && doc.title) || item.name
  const banner = doc && doc.banner
  const look = item.slug ? PROJECT_LOOK[item.slug] : undefined
  // 有 md 详情时展示完整信息；无 md 时详情页只保留标题 + 统一占位文案
  const link = doc ? doc.link || item.link : null
  // The card's proof tags lead; the md tags are only a fallback
  const tags = doc ? item.tags || doc.tags : null
  // The role lives here, in the case study header, not on the card
  const sub = doc ? [doc.role, doc.year].filter(Boolean).join('  ·  ') : ''
  // Next case study (in Work order, looping back to the first)
  const setActiveKey = useStore((st) => st.setActive)
  const ordered = data.sections.flatMap((sec) => sec.items || []).filter((it) => it.slug && getWorkDoc(it.slug))
  const at = ordered.findIndex((it) => it.slug === item.slug)
  const next = at >= 0 && ordered.length > 1 ? ordered[(at + 1) % ordered.length] : null
  const summary = doc
    ? ([
        ['Why', doc.why],
        ['How', doc.how],
        ['Outcome', doc.outcome],
      ].filter(([, v]) => v) as [string, string][])
    : []

  return (
    <>
      <motion.div
        className="wk-detail-backdrop"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: 0.3 }}
        onClick={onClose}
      />
      <motion.div
        className="wk-detail"
        ref={scrollRef}
        initial={{ opacity: 0, scale: 0.985, y: 8 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.99, y: 6 }}
        transition={{ duration: 0.42, ease: EASE }}
      >
        <button className="wk-detail-copy" onClick={copyLink} aria-label="Copy link to this case study">
          {copied ? 'Link copied' : 'Copy link'}
        </button>
        <button className="wk-detail-close" onClick={onClose} aria-label={data.closeLabel}>
          ✕
        </button>

        {look ? (
          <header className={`pj-hero ${look.cls}`}>
            <h3>{title}</h3>
            {sub && <p className="pj-sub">{sub}</p>}
            <p className="pj-big">{look.big}</p>
            <p className="pj-label">{look.label}</p>
            {item.slug !== 'foyr-ideate' && <ProjectArt slug={item.slug!} base={import.meta.env.BASE_URL} />}
          </header>
        ) : banner && !bannerError ? (
          <div className="wk-detail-banner">
            <img src={banner} alt={title} onError={() => setBannerError(true)} />
          </div>
        ) : (
          <div className="wk-detail-spacer" aria-hidden="true" />
        )}

        <article className="wk-detail-article">
          <header className="wk-detail-head">
            <h3 className="wk-detail-title">{title}</h3>
            {sub && <div className="wk-detail-sub">{sub}</div>}
            {tags && tags.length > 0 && (
              <div className="wk-detail-tags">
                {tags.map((t, i) => (
                  <span key={i} className="wk-badge">
                    {t}
                  </span>
                ))}
              </div>
            )}
          </header>

          {summary.length > 0 && (
            <dl className="wk-summary">
              {summary.map(([k, v]) => (
                <div key={k} className="wk-summary-row">
                  <dt>{k}</dt>
                  <dd>{withBold(v)}</dd>
                </div>
              ))}
            </dl>
          )}

          {(() => {
            const q = quoteFor(item.slug)
            return q ? (
              <figure className="wk-quote">
                <blockquote>“{q.quote}”</blockquote>
                <figcaption>
                  <b>{q.name}</b>, {q.role}
                </figcaption>
              </figure>
            ) : null
          })()}

          {doc && doc.body ? (
            <div className="wk-md" ref={mdRef}>
              <Suspense fallback={null}>
                <MarkdownBody>{doc.body}</MarkdownBody>
              </Suspense>
            </div>
          ) : (
            // 无 md：演示详情页支持的组件：介绍文本 + 图片/视频占位 + 跳转按钮
            <>
              <p className="wk-detail-desc">{data.detailPlaceholder}</p>
              <div className="wk-detail-ph-img" aria-hidden="true">
                <span className="wk-detail-ph-img-label">{data.phImageLabel}</span>
              </div>
              <span className="wk-detail-link is-ph" role="button" aria-disabled="true">
                {data.phButtonLabel} <span aria-hidden="true">↗</span>
              </span>
            </>
          )}

          {link && (
            <a
              className="wk-detail-link"
              href={link}
              target="_blank"
              rel="noopener noreferrer"
            >
              {data.visitLabel} <span aria-hidden="true">↗</span>
            </a>
          )}

          {next && (
            <button
              type="button"
              className="wk-next"
              onClick={() => {
                track('case_next', `${item.slug}->${next.slug}`)
                setActiveKey(next.slug!)
              }}
            >
              <span className="wk-next-label">Next case study →</span>
              <span className="wk-next-name">{next.name}</span>
              {next.meta && <span className="wk-next-line">{next.meta}</span>}
            </button>
          )}
        </article>
      </motion.div>
      <ScrollTopButton containerRef={scrollRef} className="to-top-panel" />
    </>
  )
}

// Look up a work by its key (slug, or name when it has no slug)
function findItem(sections: WorkSection[], key: string | null): WorkListItem | null {
  if (!key) return null
  for (const sec of sections) {
    for (const it of sec.items || []) if ((it.slug || it.name) === key) return it
    for (const g of sec.groups || []) for (const name of g.items) if (name === key) return { name }
  }
  return null
}

// Case study popup. Opened by a sticker, a proof chip, a résumé link or a #slug link, whether or not the
// works gallery is on the page (the gallery is off for now; see App.tsx).
export function CaseStudyHost() {
  const data = WORKS.en
  const sections = data.sections
  // Open project lives in the shared store so stickers, chips and links can all open it
  const activeKey = useStore((s) => s.active)
  const setActiveKey = useStore((s) => s.setActive)
  const active = findItem(sections, activeKey)
  useEffect(() => {
    if (activeKey) track('case_open', activeKey)
  }, [activeKey])

  // Deep link: /#iqigai opens that case study on load; opening or closing one keeps the URL in step,
  // so any case study can be shared as a link.
  useEffect(() => {
    const open = () => {
      const h = decodeURIComponent(window.location.hash.slice(1))
      if (h && findItem(sections, h)) setActiveKey(h)
    }
    open()
    window.addEventListener('hashchange', open)
    return () => window.removeEventListener('hashchange', open)
  }, [sections, setActiveKey])
  useEffect(() => {
    const base = window.location.pathname + window.location.search
    const target = activeKey && findItem(sections, activeKey) ? `${base}#${encodeURIComponent(activeKey)}` : null
    if (target) {
      if (window.location.hash !== `#${encodeURIComponent(activeKey!)}`) window.history.replaceState(null, '', target)
    } else if (window.location.hash && findItem(sections, decodeURIComponent(window.location.hash.slice(1)))) {
      window.history.replaceState(null, '', base)
    }
  }, [activeKey, sections])


  // While a case study is open: lock page scroll and close on Escape
  useEffect(() => {
    if (!active) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setActiveKey(null)
    window.addEventListener('keydown', onKey)
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      window.removeEventListener('keydown', onKey)
      document.body.style.overflow = prev
    }
  }, [active, setActiveKey])

  return (
    <AnimatePresence>
      {active && (
        <WorkDetail key={active.slug || active.name} item={active} data={data} onClose={() => setActiveKey(null)} />
      )}
    </AnimatePresence>
  )
}

export default function Works({ lang, innerRef }: { lang: 'en'; innerRef: Ref<HTMLElement> }) {
  const data = WORKS[lang]
  const sections = data.sections
  const count = sections.length

  const setActiveKey = useStore((s) => s.setActive)
  const setActive = (item: WorkListItem | null) => setActiveKey(item ? item.slug || item.name : null)

  // 竖滚 pin 转横移：测量整排卡片的实际可横移距离（px），竖滚进度 → 横移
  const galleryRef = useRef<HTMLDivElement>(null)
  const trackRef = useRef<HTMLDivElement>(null)
  const { scrollYProgress } = useScroll({
    target: galleryRef,
    offset: ['start start', 'end end'],
  })

  // track 实际宽度 - 视口宽 = 需要横移的距离；随尺寸/语言变化重测
  const [scrollRange, setScrollRange] = useState(0)
  useEffect(() => {
    const el = trackRef.current
    if (!el) return
    const measure = () => setScrollRange(Math.max(0, el.scrollWidth - window.innerWidth))
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    window.addEventListener('resize', measure)
    return () => {
      ro.disconnect()
      window.removeEventListener('resize', measure)
    }
  }, [count, lang])

  // px 数值插值（比 vw 字符串更顺）；竖滚行程与横移 1:1
  const x = useTransform(scrollYProgress, [0, 1], [0, -scrollRange])
  // 横移到底时「继续下滑」提示渐隐
  const hintOpacity = useTransform(scrollYProgress, [0.85, 1], [1, 0])

  return (
    <section className="works" id="work" lang={lang} ref={innerRef}>
      <div
        className="wk-gallery"
        ref={galleryRef}
        style={{ height: `calc(100vh + ${scrollRange}px)` }}
      >
        <div className="wk-gallery-sticky">
          <span className="wk-gallery-title">{data.title}</span>

          <motion.div className="wk-track" ref={trackRef} style={{ x }}>
            {sections.map((s) => (
              <SectionCard key={s.id} section={s} data={data} onOpen={setActive} />
            ))}
          </motion.div>

          <div className="wk-progress" aria-hidden="true">
            <motion.div className="wk-progress-fill" style={{ scaleX: scrollYProgress }} />
          </div>
          <motion.span className="wk-hint" style={{ opacity: hintOpacity }} aria-hidden="true">
            {data.hint}
          </motion.span>
        </div>
      </div>

    </section>
  )
}
