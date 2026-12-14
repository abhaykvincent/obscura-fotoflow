import React from 'react';
import './MadeWithFotoFlow.scss';
import logo from '../../assets/img/fotoflow-pro-logo.png';

export const MADE_WITH_FOTOFLOW_URL = 'https://fotoflow.co/';

/**
 * Fixed "Made with FotoFlow" badge shown at the bottom-right of the
 * client-facing pages (smart gallery, public share, selection).
 */
export default function MadeWithFotoFlow() {
  return (
    <a
      className="made-with-fotoflow"
      href={MADE_WITH_FOTOFLOW_URL}
      target="_blank"
      rel="noopener noreferrer"
      aria-label="Made with FotoFlow"
      title="Made with FotoFlow"
    >
      <img src={logo} alt="" aria-hidden="true" className="made-with-fotoflow__logo" />
      <span className="made-with-fotoflow__text">
        Made with <strong>FotoFlow</strong>
      </span>
    </a>
  );
}
