import $ from 'jquery';

import '../../../node_modules/slick-carousel/slick/slick.min';
//import Frn from './global/frn';





// Foundation JS relies on a global variable. In ES6, all imports are hoisted
// to the top of the file so if we used `import` to import Foundation,
// it would execute earlier than we have assigned the global variable.
// This is why we have to use CommonJS require() here since it doesn't
// have the hoisting behavior.
window.jQuery = $;
require('foundation-sites');

// If you want to pick and choose which modules to include, comment out the above and uncomment
// the line below
//import './lib/foundation-explicit-pieces';

$(document).foundation();
//$('ul.menu').foundation('_hideAll');
$(document).ready(function() {
  $(' .carousel-delay-1').slick({});
  $('.pillarcarousel ').slick({

    infinite: false,
    slidesToShow: 1.2,
    slidesToScroll: 1,
    mobileFirst: true,
    arrows: false,
    dots: false,
    responsive: [
      {
        breakpoint: 780,
        settings: 'unslick'
      },
      {
        breakpoint: 516,
        settings: {
          slidesToShow: 2.2,
          slidesToScroll: 2
        }
      }
    ]
  });
    $('.nfchcard-carousel ').slick({

        infinite: false,
        slidesToShow: 1,
        slidesToScroll: 1,
        mobileFirst: true,
        arrows: false,
        dots: true,
        responsive: [
            {
                breakpoint: 780,
                settings: 'unslick'
            },
            {
                breakpoint: 516,
                settings: {
                    slidesToShow: 2,
                    slidesToScroll: 2
                }
            }
        ]
    });
  $('.carousel-teaser').slick({
    infinite: true,
    slidesToShow: 1,
    slidesToScroll: 1,
    mobileFirst: true,
    arrows: false,
    dots: true,
    initialSlide: 0,
    responsive: [
      {
        breakpoint: 516,
        settings: {
          arrows: true,
          centerMode: true,
          centerPadding: '40px'
        }
      }
    ]
  });
  $('.carousel-doubleTeaser').slick({
    infinite: true,
    slidesToShow: 1,
    slidesToScroll: 1,
    mobileFirst: true,
    arrows: false,
    dots: true,
    initialSlide: 0,
    centerMode: true,
    centerPadding: '30px',
    responsive: [
      {
        breakpoint: 780,
        settings: 'unslick'
      },
      {
        breakpoint: 516,
        settings: {
          arrows: true,
          centerMode: true,
          centerPadding: '40px'
        }
      }
    ]
  });
    $('.pillarcarouselZahlen ').slick({

        infinite: false,
        slidesToShow: 2,
        slidesToScroll: 2,
        mobileFirst: true,
        arrows: false,
        dots: true,
        responsive: [
            {
                breakpoint: 780,
                settings: 'unslick'
            },
            {
                breakpoint: 516,
                settings: {
                    slidesToShow: 2,
                    slidesToScroll: 2,
                }
            }
        ]
    });
  setTimeout(function() {
    //$('.carousel-delay-1').slick('play');
    $('.carousel-delay-1 .slick-dots').css('opacity', 1);
  },2000);
  $(window).blur(function(){
    $('.flex-video-wrapper .stoerer').hide();
  });

  $('.fn-transition').addClass('animate');

  (function setActiveGlassNav() {
    const page = location.pathname
      .replace(/\/$/, '')
      .split('/').pop()
      ?.replace('.html', '') || 'index';

    document
      .querySelectorAll('#header.site-header .nav-list > .nav-item > a')
      .forEach(link => {
        const href = link.getAttribute('href');
        if (!href || href === '#') return;

        const target = href
          .replace(/\/$/, '')
          .split('/').pop()
          ?.replace('.html', '');

        const isActive =
          target === page || (page === 'index' && (!target || target === 'index'));

        link.toggleAttribute('aria-current', isActive);
        link.closest('.nav-item')?.classList.toggle('is-current', isActive);
      });
  })();

  $('.submenu-toggle').click(function(event) {
    var isActive = $(this).parents('.frn_channel').hasClass('active');
    $('.frn_channel').removeClass('active');
    if(isActive) {
      $(this).parents('.frn_channel').removeClass('active');
    }
    else {
      $(this).parents('.frn_channel').addClass('active');
    }
  });


  $('.frnloginHeader').click(function() {
    var isActivefrnmaillogin = $('#frnLoginForm').hasClass('hide-for-small-only');
    var isActivefrnmailregistration = $('.frnRegisterieren').hasClass('hide-for-small-only');
    if(isActivefrnmaillogin && isActivefrnmailregistration) {
      $('#frnLoginForm').removeClass('hide-for-small-only');
      $('.frnRegisterieren').removeClass('hide-for-small-only');
    }
    else {
      $('#frnLoginForm').addClass('hide-for-small-only');
      $('.frnRegisterieren').addClass('hide-for-small-only');
    }
  });

  /* hamburger menu wala */
    $('.hamburger-menu').click(function() {
        $('.hamburger-menu').toggleClass('actives');
        $('#header').toggleClass('menu-open');
    });
    $('.hamburgerClose-button').hide();

    $('.hamburger-button,.hamburgerClose-button').on('click',function(){

        $('.hamburger-button,.hamburgerClose-button').toggle()
    });

    if (screen.width <= 1170) {
    $(".frnKopf a.frnKopfLink").click(function(){
            event.preventDefault();
            var text = $(this).text();
            var trimText = text.trim();

            var getattribute = $(".menu > li .frnKopf").attr("aria-expanded");


            $(".js-drilldown-back a").text("");

            $("li.js-drilldown-back").css("width", "12%");
            $(".js-drilldown-back a").append(" &#171; ");
            $(".js-drilldown-back a").css("font-size", "40px");

            $("#header").addClass('Submenuopen');
            return;
    });
    }

/* quick fix */

  /* onclick-events */
  $("a[data-on-click]").on( "click", function(e){eval($(this).attr('data-on-click'))});

  $(".js-drilldown-back").click(function(){

    $("#header").removeClass('Submenuopen');
  });

    $("button.menu-icon").click(function(){
        $("#header").toggleClass("Menuopen");
    });


    $(".hamburger-button").click(function(){
      //  setTimeout(function() {
            jQuery('ul.drilldown').removeClass('invisible');
            jQuery('ul.drilldown').addClass('visible');
            jQuery('ul.is-drilldown-submenu').removeClass('visible');
            jQuery('ul.is-drilldown-submenu').addClass('invisible');
            jQuery('ul.is-drilldown-submenu').removeClass('is-active');
      //  },100);
    });
    $(".hamburgerClose-button").click(function(){
        $("#header").removeClass('Submenuopen');
    });

    /* slick start*/
    $(".carousel").slick({
            dots: true,
            speed: 300
        });
    $('.mySlick').slick({
        autoplay: true,
        autoplaySpeed: 7000,
        arrows: false,
        cssEase: 'ease-in-out',
        lazyLoad: 'progressive',
        dots: false,
        fade: true,
        speed: 500
    });
    /* Expandable button publication*/
$(".publicationexpandableButtonDown").click(function () {
  var listItems = $(".publicationexpandableButtonDown");
  for (let i=  0; i < listItems.length; i++) {
    listItems[i].classList.remove("active");
  }
  this.classList.add("active");

  $(".publicationexpandableButtonDown.active").parent().find(".publicationAusklapperContent").show();
  $(".publicationexpandableButtonDown.active").css("display", "none");
  $(".publicationexpandableButtonDown.active").prev().css("display", "block");

});

$(".publicationexpandableButtonUp").click(function() {
  var listItems = $(".publicationexpandableButtonUp");
  for (let i = 0; i < listItems.length; i++) {
    listItems[i].classList.remove("active")
  }
  this.classList.add("active");
  $(".publicationexpandableButtonUp.active").parent().find(".publicationAusklapperContent").hide();
  $(".publicationexpandableButtonUp.active").css("display", "none");
  $(".publicationexpandableButtonUp.active").next().show();
});
    /* expandable button standorte */

    $(".expandableButtonDown").click(function() {
        var listItems = $(".expandableButtonDown");
        for (let i = 0; i < listItems.length; i++) {
            listItems[i].classList.remove("active");
            //listItems[i].classList.add("active");
        }
        this.classList.add("active");
        $(".expandableButtonDown.active").next().css("display", "none");
        $(".expandableButtonDown.active").parent().css("height", "auto");
        $(".expandableButtonDown.active").parent().css("padding-bottom", "60px");
        $(".expandableButtonDown.active").css("display", "none");
        $(".expandableButtonDown.active").prev().css("display", "block");
    });
    $(".expandableButtonUp").click(function() {
        var listItems = $(".ausklapperexpandableButtonUp");
        for (let i = 0; i < listItems.length; i++) {
            listItems[i].classList.remove("active");
            //listItems[i].classList.add("active");
        }
        this.classList.add("active");
        $(".fadeout").css("display", "block");
        $(".expandableButtonUp.active").parent().css("height", "350px");
        $(".expandableButtonUp.active").next().css("display", "block");
        $(".expandableButtonUp.active").css("display", "none");

    });
/* ausklapper aufsichtsrat */
    $(".ausklapperexpandableButtonDown").click(function() {
        var listItems = $(".ausklapperexpandableButtonDown");
        for (let i = 0; i < listItems.length; i++) {
            listItems[i].classList.remove("active");
            //listItems[i].classList.add("active");
        }
       this.classList.add("active");
        $(".ausklapperexpandableButtonDown.active").next().css("display", "none");
        $(".ausklapperexpandableButtonDown.active").parent().css("height", "auto");
        $(".ausklapperexpandableButtonDown.active").parent().css("padding-bottom", "60px");
        $(".ausklapperexpandableButtonDown.active").css("display", "none");
        $(".ausklapperexpandableButtonDown.active").prev().css("display", "block");
    });
    $(".ausklapperexpandableButtonUp").click(function() {
        var listItems = $(".ausklapperexpandableButtonUp");
        for (let i = 0; i < listItems.length; i++) {
            listItems[i].classList.remove("active");
            //listItems[i].classList.add("active");
        }
        this.classList.add("active");
        $(".ausklapperfadeout").css("display", "block");
        $(".ausklapperexpandableButtonUp.active").parent().css("height", "100px");
        $(".ausklapperexpandableButtonUp.active").next().css("display", "block");
        $(".ausklapperexpandableButtonUp.active").css("display", "none");

    });

/* lax parallex x plugin setup config */
    if (typeof window.lax !== "undefined") {
        lax.init()
        lax.addDriver('scrollY', function() {
            return window.scrollY
        })
        lax.addElements('.decoration_left', {
            scrollY: {
                translateY: [
                    ["elInY", "elCenterY", "elOutY"],
                    ['screenHeight/4', 'screenHeight/10', 0],

                ]
            }
        })

        lax.addElements('.decoration_right', {
            scrollY: {

                translateY: [
                    ["elInY", "elCenterY", "elOutY"],
                    ['screenHeight/4', 'screenHeight/10', 0],
                ]
            }
        })
    }

});


$("#frnMain .menu:not('.menu-secondary') li").each(function (index) {
  var pathname = document.location.pathname;
  if(pathname == $(this).find('a').attr('href')){
    $(this).addClass('is-active');
  }
})

$(".menu-secondary li:first").addClass("is-active");
$(".sort-module-item:first").addClass("is-active");


$('#frnMain .menu').on('click', 'li', function(){
    $('#frnMain .menu li').removeClass('is-active');
    $(this).addClass('is-active');
});

if (window.Frn && typeof window.Frn.fireEvent === "function") {
  window.Frn.fireEvent('MainLibLoaded');
}

const page = location.pathname
  .replace(/\/$/, '')
  .split('/')
  .pop()
  ?.replace('.html', '')
  .toLowerCase();

if (document.querySelector('.nav-item-auth')) {
  import('./account').catch((err) => console.error('Failed to load account module', err));
  import('./auth').catch((err) => console.error('Failed to load auth module', err));
}

if (page === 'news' || page === 'news_article') {
  import('./news').catch((err) => console.error('Failed to load news module', err));
}

if (page === 'gallery' || page === 'team') {
  import('./gallery').catch((err) => console.error('Failed to load gallery module', err));
}

if (page === 'team') {
  import('./team').catch((err) => console.error('Failed to load team module', err));
}


