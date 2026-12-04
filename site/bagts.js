/* Тэнгэрийн багц: 30 хоногийн эрх идэвхтэй бол бүх уншлагыг нээнэ.
   Хуудасны үндсэн скриптээс өмнө ачаалагдана (window.TZ_ACTIVE). */
(function(){
  var exp=0,phone="";
  try{var a=JSON.parse(localStorage.getItem("tz-access")||"null");exp=a&&a.exp?new Date(a.exp).getTime():0;phone=localStorage.getItem("tz-phone")||""}catch(e){}
  window.TZ_ACTIVE=exp>Date.now();
  if(!phone||!window.fetch)return;
  fetch("/api/access",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({phone:phone,peek:1})})
    .then(function(r){return r.json()})
    .then(function(j){
      if(!j||!j.ok)return;
      try{localStorage.setItem("tz-access",JSON.stringify({exp:j.active?j.expires:0}))}catch(e){}
      if(!!j.active!==window.TZ_ACTIVE)location.reload();
    }).catch(function(){});
})();
