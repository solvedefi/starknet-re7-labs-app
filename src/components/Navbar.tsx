import { ChevronDown } from 'lucide-react';
import NextLink from 'next/link';
import { useAtom, useSetAtom } from 'jotai';
import {
  connect,
  ConnectOptionsWithConnectors,
  StarknetkitConnector,
} from 'starknetkit';

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from './ui/dropdown-menu';
import { cn } from '@/lib/utils';
import { getERC20Balance } from '@/store/balance.atoms';
import { addressAtom } from '@/store/claims.atoms';
import { lastWalletAtom } from '@/store/utils.atoms';
import {
  getEndpoint,
  getTokenInfoFromName,
  shortAddress,
  standariseAddress,
  truncate,
} from '@/utils';
import fulllogo from '@public/fulllogo.png';
import active from '@public/active.png';
import connectImg from '@public/connect.png';
import close from '@public/close.png';
import {
  InjectedConnector,
  useAccount,
  useConnect,
  useDisconnect,
  useStarkProfile,
} from '@starknet-react/core';
import mixpanel from 'mixpanel-browser';
import { useEffect, useMemo, useRef, useState } from 'react';
import { isMobile } from 'react-device-detect';
import { constants } from 'starknet';
import {
  ArgentMobileConnector,
  isInArgentMobileAppBrowser,
} from 'starknetkit/argentMobile';
import {
  BraavosMobileConnector,
  isInBraavosMobileAppBrowser,
} from 'starknetkit/braavosMobile';
import { WebWalletConnector } from 'starknetkit/webwallet';
import TncModal from './TncModal';

export function getConnectors(isMobile: boolean) {
  const mobileConnector = ArgentMobileConnector.init({
    options: {
      dappName: 'Re7',
      url: getEndpoint(),
      chainId: constants.NetworkName.SN_MAIN,
    },
    inAppBrowserOptions: {},
  }) as StarknetkitConnector;

  const mobileBraavosConnector = BraavosMobileConnector.init({
    inAppBrowserOptions: {},
  }) as StarknetkitConnector;

  const argentXConnector = new InjectedConnector({
    options: {
      id: 'argentX',
      name: 'Ready',
    },
  });

  const braavosConnector = new InjectedConnector({
    options: {
      id: 'braavos',
      name: 'Braavos',
    },
  });

  const keplrConnector = new InjectedConnector({
    options: {
      id: 'keplr',
      name: 'Keplr',
    },
  });

  const fordefiConnector = new InjectedConnector({
    options: {
      id: 'fordefi',
      name: 'FordeFi',
    },
  });

  const isInstalled = [
    argentXConnector,
    braavosConnector,
    keplrConnector,
    fordefiConnector,
  ].map((wallet) => {
    return {
      id: wallet.id,
      isInstalled:
        typeof window === 'undefined'
          ? false
          : window[`starknet_${wallet.id}`] !== undefined,
    };
  });

  const webWalletConnector = new WebWalletConnector({
    url: 'https://web.argent.xyz',
  }) as StarknetkitConnector;

  if (isInArgentMobileAppBrowser()) {
    return [mobileConnector];
  } else if (isInBraavosMobileAppBrowser()) {
    return [mobileBraavosConnector];
  } else if (isMobile) {
    return [mobileConnector, mobileBraavosConnector, webWalletConnector];
  }

  const defaultConnectors = [
    argentXConnector,
    braavosConnector,
    keplrConnector,
    fordefiConnector,
  ];

  // put uninstall wallets at the end
  const sortedConnectors: any[] = defaultConnectors.sort((a, b) => {
    const aInstalled = isInstalled.find(
      (wallet) => wallet.id === a.id,
    )?.isInstalled;
    const bInstalled = isInstalled.find(
      (wallet) => wallet.id === b.id,
    )?.isInstalled;

    if (aInstalled && bInstalled) {
      return 0;
    } else if (aInstalled) {
      return -1;
    }
    return 1;
  });

  sortedConnectors.push(mobileConnector);
  sortedConnectors.push(webWalletConnector);
  return sortedConnectors;
}

interface NavbarProps {
  hideTg?: boolean;
  forceShowConnect?: boolean;
}

export default function Navbar(_props: NavbarProps) {
  const { address, connector } = useAccount();
  const { disconnectAsync } = useDisconnect();
  const setAddress = useSetAtom(addressAtom);
  const { data: starkProfile } = useStarkProfile({
    address,
    useDefaultPfp: true,
  });
  const { connect: connectSnReact, connectors: snConnectors } = useConnect();

  const [, setLastWallet] = useAtom(lastWalletAtom);

  const getTokenBalance = async (token: string, address: string) => {
    const tokenInfo = getTokenInfoFromName(token);
    const balance = await getERC20Balance(tokenInfo, address);

    return balance.amount.toEtherToFixedDecimals(6);
  };

  const connectorConfig: ConnectOptionsWithConnectors = useMemo(() => {
    return {
      modalMode: 'alwaysAsk',
      modalTheme: 'dark',
      webWalletUrl: 'https://web.argent.xyz',
      argentMobileOptions: {
        dappName: 'Re7',
        chainId: constants.NetworkName.SN_MAIN,
        url: getEndpoint(),
      },
      dappName: 'Re7',
      connectors: getConnectors(isMobile) as StarknetkitConnector[],
    };
  }, [isMobile]);

  const [isWalletConnected, setIsWalletConnected] = useState(false);

  async function connectWallet(config = connectorConfig) {
    try {
      const { connector } = await connect(config);

      if (connector) {
        connectSnReact({ connector: connector as any });
        setIsWalletConnected(true);
      }
    } catch (error) {
      console.error('connectWallet error', error);
    }
  }

  // Silent reconnect on load. The wallet extension can inject after this
  // component mounts, in which case a single attempt fails (and starknetkit's
  // `neverAsk` connect then wipes the saved wallet). So retry for a few
  // seconds, using the connector's own readiness check: it never opens a popup.
  const addressRef = useRef(address);
  addressRef.current = address;
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const lastId =
        localStorage.getItem('starknetLastConnectedWallet') ??
        localStorage.getItem('lastUsedConnector');
      if (!lastId) return;
      const connector = snConnectors.find((c) => c.id === lastId);
      if (!connector) return;
      for (const delay of [0, 300, 700, 1500, 3000]) {
        await new Promise((resolve) => setTimeout(resolve, delay));
        if (cancelled || addressRef.current) return;
        try {
          if (await connector.ready()) {
            connectSnReact({ connector });
            return;
          }
        } catch (error) {
          // wallet not injected yet; try again
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    (async () => {
      if (address) {
        setIsWalletConnected(true);
        const standardAddr = standariseAddress(address);
        const userProps = {
          address: standardAddr,
          ethAmount: await getTokenBalance('ETH', address),
          usdcAmount: await getTokenBalance('USDC', address),
          strkAmount: await getTokenBalance('STRK', address),
        };
        mixpanel.track('wallet connect trigger', userProps);
        mixpanel.identify(standariseAddress(standardAddr));
        mixpanel.people.set(userProps);
      } else {
        setIsWalletConnected(false);
      }
    })();
  }, [address]);

  // Set last wallet when a new wallet is connected
  useEffect(() => {
    if (connector) {
      const name: string = connector.id;
      setLastWallet(name);
      setIsWalletConnected(true);
    }
  }, [connector]);

  // set address atom
  useEffect(() => {
    setAddress(address);
  }, [address]);

  const connectorDisplayDetails = useMemo(() => {
    const icon = connector?.icon;
    if (icon) {
      const iconString = typeof icon === 'string' ? icon : icon?.dark;
      const iconSrc = iconString.startsWith('data:image')
        ? iconString
        : `data:image/svg+xml;utf8,${encodeURIComponent(iconString)}`;
      return {
        icon: iconSrc,
        rounded: false,
      };
    }
    return {
      icon: active.src,
      rounded: true,
    };
  }, [connector]);

  const buttonClasses = cn(
    'flex items-center gap-2 self-center rounded-[146px] border border-[#2F2F2F] px-4 py-2.5 text-[0.8rem] font-semibold leading-none text-white hover:border-white sm:px-5 sm:text-[15px]',
  );
  const buttonStyle = {
    background: isWalletConnected
      ? 'linear-gradient(to right, #2E45D0, #B1525C)'
      : '#2F2F2F',
  };

  return (
    <div className="fixed top-0 z-[999] w-full bg-[#0C0C0C]">
      <TncModal />
      <div className="mx-auto w-full max-w-[1400px] px-5 pb-2.5 pt-5">
        <div className="flex w-full">
          <NextLink href="/" className="my-auto mr-auto text-left">
            <img src={fulllogo.src} alt="logo" className="h-10 md:h-[50px]" />
          </NextLink>

          {!address ? (
            <button
              type="button"
              className={buttonClasses}
              style={buttonStyle}
              onClick={() => connectWallet()}
            >
              <span className="flex items-center gap-2">
                <span>CONNECT</span>
                <img
                  src={connectImg.src}
                  alt="pfp"
                  className="h-3 w-3 rounded-full sm:h-[18px] sm:w-[18px]"
                />
              </span>
            </button>
          ) : (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button
                  type="button"
                  className={buttonClasses}
                  style={buttonStyle}
                >
                  <span className="flex items-center gap-2">
                    <img
                      src={connectorDisplayDetails.icon}
                      alt="pfp"
                      className={cn(
                        'h-[15px] w-[15px]',
                        connectorDisplayDetails.rounded && 'rounded-full',
                      )}
                    />
                    <span>
                      {starkProfile && starkProfile.name
                        ? truncate(starkProfile.name, 6, isMobile ? 0 : 6)
                        : shortAddress(address, 4, isMobile ? 0 : 4)}
                    </span>
                    <ChevronDown className="h-4 w-4" />
                  </span>
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent className="w-[180px] rounded-[9px] bg-highlight text-white">
                <DropdownMenuItem
                  className="h-[52px] cursor-pointer focus:bg-white/10"
                  onClick={() => {
                    disconnectAsync().then(() => {
                      setLastWallet(null);
                      setIsWalletConnected(false);
                    });
                  }}
                >
                  DISCONNECT
                  <img src={close.src} alt="pfp" className="ml-auto h-3 w-3" />
                </DropdownMenuItem>
                <DropdownMenuItem
                  className="h-[52px] cursor-pointer focus:bg-white/10"
                  onClick={() => connectWallet()}
                >
                  SWITCH
                  <img
                    src={connectImg.src}
                    alt="pfp"
                    className="ml-auto h-3.5 w-3.5"
                  />
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          )}
        </div>
      </div>
    </div>
  );
}
