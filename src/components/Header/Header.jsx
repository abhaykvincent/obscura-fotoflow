import React, { useEffect, useState } from 'react';
import { MdOutlineMenu } from "react-icons/md";
import { MdClose } from "react-icons/md";
import { useSelector } from 'react-redux';
import { useLocation } from 'react-router';
import { selectUserStudio } from '../../app/slices/authSlice';
import SearchInput from '../Search/SearchInput';
import { selectStudioAdminSettings } from '../../app/slices/adminSettingsSlice';
import { selectStudio } from '../../app/slices/studioSlice';
import { isMainPage } from '../../utils/navigationPages';
const Header = () => {

  const defaultStudio = useSelector(selectUserStudio)
      const studio = useSelector(selectStudio);
  const [searchQuery, setSearchQuery] = useState('');
  const [hamburgerActive, setHamburgerActive] = useState(false);
  //handle hamburger active
  const handleHamburger = ()=>{
    setHamburgerActive(!hamburgerActive)
  }

  useEffect(() => {
    const sidebar = document.querySelector('.sidebar');
    if (hamburgerActive) {
      sidebar?.classList.remove('hide');
    } else {
      sidebar?.classList.add('hide');
    }

    const isMobile = window.matchMedia('(max-width: 720px)').matches;
    if (!hamburgerActive || !isMobile) return undefined;

    // Keep the page behind the drawer stationary without losing its prior
    // overflow setting (which may be managed by another overlay).
    const previousBodyOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const closeOnEscape = (event) => {
      if (event.key === 'Escape') setHamburgerActive(false);
    };
    const closeFromSidebar = () => setHamburgerActive(false);

    document.addEventListener('keydown', closeOnEscape);
    window.addEventListener('fotoflow:close-sidebar', closeFromSidebar);

    return () => {
      document.body.style.overflow = previousBodyOverflow;
      document.removeEventListener('keydown', closeOnEscape);
      window.removeEventListener('fotoflow:close-sidebar', closeFromSidebar);
    };
  }, [hamburgerActive]);

  const handleSearchInputChange = (e) => {
    setSearchQuery(e.target.value);
  };  const location = useLocation();
  useEffect(() => {
    setHamburgerActive(false)
  }, [location]);

  return (
    <header className='header'>
      <div className="logo-wrapper">
        <div className="logo" style={studio?.studioLogo ? { backgroundImage: `url(${studio.studioLogo})`, backgroundSize: 'contain', backgroundPosition: 'center' } : {}}></div>
        <div className="studio-name-logo">{studio?.name}</div>
      </div>
      <div id="header-feature-content"></div>
      {isMainPage(location.pathname) && (
        <div className="hamburger"
        onClick={handleHamburger}
        >
          {
            <svg stroke="currentColor" fill="currentColor" strokeWidth="0" viewBox="0 0 24 24" height="1em" width="1em" xmlns="http://www.w3.org/2000/svg">
              <path fill="none" d="M0 0h24v24H0V0z"></path>
             { hamburgerActive?
              <path d="M19 6.41L17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z"></path>:
              <path d="M3 18h18v-2H3v2zm0-5h18v-2H3v2zm0-7v2h18V6H3z"></path>}
            </svg>
          }
        </div>
      )}
    </header>
  );
};

export default Header;
