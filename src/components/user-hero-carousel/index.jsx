import React, { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'motion/react';
import {
    RiArrowRightLine,
    RiArrowLeftSLine,
    RiArrowRightSLine,
} from 'react-icons/ri';
import './style.css';

const SLIDES = [
    {
        id: 'transparency',
        kicker: 'Congresso Nacional',
        title: 'Acompanhamento de mandatos e gastos públicos',
        description:
            'Consulte notas fiscais da Cota Parlamentar, projetos de lei em tramitação na Câmara e no Senado e registros públicos do Tribunal de Contas.',
        actions: [
            { label: 'Consultar parlamentares', path: '/lawmakers', variant: 'primary' },
            { label: 'Trilhas de formação', path: '/learn', variant: 'secondary' },
        ],
    },
    {
        id: 'courses',
        kicker: 'Academia Cívica',
        title: 'Formação prática sobre orçamento e processo legislativo',
        description:
            'Aulas diretas sobre funcionamento da Lei Orçamentária Anual, execução de emendas parlamentares e pedidos pela Lei de Acesso à Informação.',
        actions: [
            { label: 'Acessar catálogo de trilhas', path: '/learn', variant: 'primary' },
            { label: 'Diretório legislativo', path: '/lawmakers', variant: 'outline' },
        ],
    },
    {
        id: 'ai',
        kicker: 'Assistente Cívica',
        title: 'Tradução de projetos de lei e consulta a dados abertos',
        description:
            'Tire dúvidas sobre regras parlamentares e peça explicações em linguagem simples sobre matérias legislativas e prestação de contas.',
        actions: [
            { label: 'Abrir conversa', path: '/chat', variant: 'primary' },
            { label: 'Ver projetos e mandatos', path: '/lawmakers', variant: 'outline' },
        ],
    },
];

const slideVariants = {
    enter: (direction) => ({
        x: direction > 0 ? 80 : -80,
        opacity: 0,
    }),
    center: {
        x: 0,
        opacity: 1,
        transition: {
            x: { type: 'spring', stiffness: 320, damping: 30 },
            opacity: { duration: 0.2 },
        },
    },
    exit: (direction) => ({
        x: direction > 0 ? -80 : 80,
        opacity: 0,
        transition: {
            x: { type: 'spring', stiffness: 320, damping: 30 },
            opacity: { duration: 0.16 },
        },
    }),
};

export default function UserHeroCarousel() {
    const navigate = useNavigate();
    const [[page, direction], setPage] = useState([0, 0]);
    const [isHovered, setIsHovered] = useState(false);

    const activeIndex = ((page % SLIDES.length) + SLIDES.length) % SLIDES.length;

    const paginate = useCallback((newDirection) => {
        setPage(([prevPage]) => [prevPage + newDirection, newDirection]);
    }, []);

    const goToSlide = (targetIndex) => {
        const diff = targetIndex - activeIndex;
        if (diff !== 0) {
            setPage(([prevPage]) => [prevPage + diff, diff > 0 ? 1 : -1]);
        }
    };

    useEffect(() => {
        if (isHovered) return undefined;
        const timer = setInterval(() => {
            paginate(1);
        }, 7000);

        return () => clearInterval(timer);
    }, [isHovered, paginate]);

    const activeSlide = SLIDES[activeIndex];

    return (
        <section
            className="user-hero-carousel"
            aria-label="Destaques da plataforma"
            onMouseEnter={() => setIsHovered(true)}
            onMouseLeave={() => setIsHovered(false)}
        >
            <button
                type="button"
                className="user-hero-arrow-btn user-hero-arrow-btn--prev"
                onClick={() => paginate(-1)}
                aria-label="Slide anterior"
            >
                <RiArrowLeftSLine size={22} />
            </button>

            <button
                type="button"
                className="user-hero-arrow-btn user-hero-arrow-btn--next"
                onClick={() => paginate(1)}
                aria-label="Próximo slide"
            >
                <RiArrowRightSLine size={22} />
            </button>

            <div className="user-hero-slide-wrapper">
                <AnimatePresence custom={direction} mode="wait" initial={false}>
                    <motion.div
                        key={page}
                        custom={direction}
                        variants={slideVariants}
                        initial="enter"
                        animate="center"
                        exit="exit"
                        drag="x"
                        dragConstraints={{ left: 0, right: 0 }}
                        dragElastic={0.35}
                        onDragEnd={(_, { offset, velocity }) => {
                            const swipe = Math.abs(offset.x) * velocity.x;
                            if (swipe < -8000 || offset.x < -60) {
                                paginate(1);
                            } else if (swipe > 8000 || offset.x > 60) {
                                paginate(-1);
                            }
                        }}
                        className="user-hero-slide"
                    >
                        <div className="user-hero-content">
                            <span className="user-hero-kicker">{activeSlide.kicker}</span>

                            <h1 className="user-hero-title">{activeSlide.title}</h1>

                            <p className="user-hero-description">{activeSlide.description}</p>

                            <div className="user-hero-actions">
                                {activeSlide.actions.map((act) => (
                                    <button
                                        key={act.label}
                                        type="button"
                                        className={`user-hero-btn user-hero-btn--${act.variant}`}
                                        onClick={() => navigate(act.path)}
                                    >
                                        <span>{act.label}</span>
                                        {act.variant === 'primary' && (
                                            <RiArrowRightLine size={16} aria-hidden="true" />
                                        )}
                                    </button>
                                ))}
                            </div>
                        </div>
                    </motion.div>
                </AnimatePresence>
            </div>

            <div className="user-hero-pagination" role="tablist" aria-label="Selecionar destaque">
                {SLIDES.map((slide, idx) => {
                    const isActive = idx === activeIndex;
                    return (
                        <button
                            key={slide.id}
                            type="button"
                            role="tab"
                            aria-selected={isActive}
                            aria-label={`Slide ${idx + 1}: ${slide.title}`}
                            className="user-hero-dot-btn"
                            onClick={() => goToSlide(idx)}
                        >
                            <span
                                className={`user-hero-dot ${isActive ? 'user-hero-dot--active' : ''}`}
                            />
                        </button>
                    );
                })}
            </div>
        </section>
    );
}
