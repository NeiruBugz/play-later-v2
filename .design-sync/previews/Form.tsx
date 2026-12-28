import {
  Button,
  Form,
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
  Input,
  Textarea,
  useForm,
} from "continue-ui";

export const ProfileForm = () => {
  const form = useForm({
    defaultValues: { username: "ash-twin", bio: "Mostly metroidvanias." },
  });
  return (
    <Form {...form}>
      <form
        className="flex max-w-sm flex-col gap-4"
        onSubmit={form.handleSubmit(() => {})}
      >
        <FormField
          control={form.control}
          name="username"
          render={({ field }) => (
            <FormItem>
              <FormLabel>Username</FormLabel>
              <FormControl>
                <Input {...field} />
              </FormControl>
              <FormDescription>Other people see this name.</FormDescription>
              <FormMessage />
            </FormItem>
          )}
        />
        <FormField
          control={form.control}
          name="bio"
          render={({ field }) => (
            <FormItem>
              <FormLabel>About you</FormLabel>
              <FormControl>
                <Textarea {...field} />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />
        <Button type="submit" className="self-start">
          Save changes
        </Button>
      </form>
    </Form>
  );
};

const usernameErrors = {
  username: {
    type: "pattern",
    message: "Use letters, numbers and dashes only",
  },
};

export const WithError = () => {
  const form = useForm({
    defaultValues: { username: "ash twin" },
    errors: usernameErrors,
  });
  return (
    <Form {...form}>
      <form className="max-w-sm">
        <FormField
          control={form.control}
          name="username"
          render={({ field }) => (
            <FormItem>
              <FormLabel>Username</FormLabel>
              <FormControl>
                <Input {...field} />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />
      </form>
    </Form>
  );
};
