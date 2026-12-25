      program dgains
c     Validation 8.2, configuration A (docs/VALIDATION.md): the maximum
c     gains (dBi) at 1..30 MHz of a VOACAP antenna file of a CCIR type
c     (here types 5 and 7, HFBC84 log periodic and rhombic), as VOACAP's
c     Windows antenna editor writes them in its D_Gains lines, which
c     voacapl needs for these types but cannot compute. Uses voacapl's
c     own routines: antinit2 (real-ground maximum z6) and dirgain
c     (Simpson integration over perfectly conducting ground). Reproduces
c     the D_Gains lines of voacapl's samples/sample.05 and sample.07
c     within 0.01 dB. Build with build-dgains.sh.
c
c       dgains FILE   (prints the three D_Gains lines last)
      common /ccirparm/ parm(20),z6,umax,vmax,giso,
     +                  modegain,gainmax(3,2),gainmaxb(30)
      common /c_bar/ pct_done,s_pct_done,pct_fact,iabort_dir
         real*8 pct_done
         character s_pct_done*4
      character fname*200, desc*70
      dimension g(30)
      call get_command_argument(1,fname)
      open(10,file=fname,status='old')
      read(10,'(a)') desc
      read(10,*) n
      do i=1,n
         read(10,*) parm(i)
      end do
      do i=n+1,20
         parm(i)=0.
      end do
      close(10)
      modegain=0
      iabort_dir=0
      pct_done=0.
      pct_fact=0.
      jant=nint(parm(2))
      do 20 ifr=1,30
         parm(5)=ifr
         call antinit2
         call dirgain(jant,z6,gi,*90)
         g(ifr)=gi
         write(*,'(a,i3,a,f8.3,a,f6.1,a,f6.1)') 'f=',ifr,' g=',gi,
     +        ' umax=',umax,' vmax=',vmax
20    continue
c          The editor writes 0 at 1 MHz, below VOACAP's frequency range.
      g(1)=0.
      write(*,'(a,10f6.2)') 'D_Gains = ',(g(i),i=1,10)
      write(*,'(a,10f6.2)') 'D_Gains = ',(g(i),i=11,20)
      write(*,'(a,10f6.2)') 'D_Gains = ',(g(i),i=21,30)
      stop
90    stop 'aborted'
      end
