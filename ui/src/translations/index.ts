import { createMessagesHook } from '@ismou-workspace/translations/react';
import { en } from './en';
import { fr } from './fr';

/** The shared texts of Pass' clients, merged over the platform's, in the language spoken here. */
export const usePassUiMessages = createMessagesHook({ en, fr });
