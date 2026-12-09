import { Toast } from '@tamagui/toast';
import type {
  ToastItemRenderProps,
  ToastRootProps,
  ToastViewportProps,
} from '@tamagui/toast';
import { Spinner } from 'tamagui';

import { CircleCheck, Info, OctagonX, TriangleAlert } from '../icons';
import { XStack, YStack } from '../primitives';
import { Button } from './button';

/**
 * Le notifiche a comparsa: «salvato», «import avviato», «non è riuscito».
 *
 * `toast` ha la stessa API di sonner — `toast`, `toast.success`,
 * `toast.error`, `toast.warning` — ed è globale: le schermate lo chiamano da
 * dove vogliono, e `<Toaster />` si monta una volta sola nel layout.
 * `@tamagui/toast` è fra le dipendenze fissato alla stessa versione del
 * resto, o si porterebbe dietro un secondo core.
 */
export { toast } from '@tamagui/toast';

/**
 * Le icone per tipo. Tamagui non ne mette di sue: senza questa mappa un errore
 * e un successo sarebbero lo stesso rettangolo. `loading` è lo Spinner, che
 * gira da sé invece di un'icona da animare.
 */
const icons: ToastRootProps['icons'] = {
  success: <CircleCheck size={16} color="green11" />,
  info: <Info size={16} color="color11" />,
  warning: <TriangleAlert size={16} color="amber11" />,
  error: <OctagonX size={16} color="red11" />,
  loading: <Spinner size="small" color="color11" />,
};

/**
 * La scheda di un toast. `@tamagui/toast` 3 è solo il comportamento: fondo,
 * bordo e testo stanno nella pelle di `tamagui`, che ha i colori della v6.
 * Senza questa, il toast era testo nudo sopra la pagina.
 */
function renderToast({ toast, index, handleClose }: ToastItemRenderProps) {
  const title = typeof toast.title === 'function' ? toast.title() : toast.title;
  const description =
    typeof toast.description === 'function'
      ? toast.description()
      : toast.description;
  const action = toast.action;

  return (
    <Toast.Item
      toast={toast}
      index={index}
      bg="surface"
      borderWidth={1}
      borderColor="borderColor"
      rounded={12}
      px={14}
      py={12}
      shadowColor="rgba(0, 0, 0, 0.18)"
      shadowOffset={{ width: 0, height: 4 }}
      shadowRadius={12}
    >
      <XStack items="center" gap={10}>
        <Toast.Icon />
        <YStack flex={1} gap={2}>
          {title ? (
            <Toast.Title fontSize={14} lineHeight="20px" color="color12">
              {title}
            </Toast.Title>
          ) : null}
          {description ? (
            <Toast.Description fontSize={13} lineHeight="18px" color="color11">
              {description}
            </Toast.Description>
          ) : null}
        </YStack>
        {action ? (
          <Button
            size="sm"
            variant="outline"
            onPress={(event) => {
              action.onClick?.(event as never);
              handleClose();
            }}
          >
            {action.label}
          </Button>
        ) : null}
      </XStack>
    </Toast.Item>
  );
}

export type ToasterProps = Omit<ToastRootProps, 'children'> & {
  /** La distanza dai bordi: sul telefono il toast sta sopra la barra delle schede. */
  offset?: ToastViewportProps['offset'];
};

export function Toaster({ offset, ...props }: ToasterProps) {
  return (
    <Toast position="bottom-right" icons={icons} {...props}>
      <Toast.Viewport offset={offset}>
        <Toast.List renderItem={renderToast} />
      </Toast.Viewport>
    </Toast>
  );
}
